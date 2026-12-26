"""The approval engine. It knows nothing about leave or money: company/kinds.py says what a request is.

A request keeps its own copy of the steps it was sent with, so changing the steps never touches one already on its way.
Every change is written with the `v` it was read with; two people answering at the same moment cannot both win."""

import uuid
from datetime import timedelta
from typing import Optional

from fastapi import HTTPException

from company.access import ON_TEAM, OWNER, access_of, all_roles
from company.office import today
from company.people import owner_id, work_name
from lib.admin import log
from lib.db import db
from lib.notify import notify
from models.rides import utcnow

HR_ROLES = ["hr_head", "hr"]
LABELS = {"manager": "Manager", "department_head": "Department head", "hr": "HR", "ceo": "CEO"}


def _step(*who: str, **more) -> dict:
    return {"approvers": [{"who": w, "id": None} for w in who], "need": "all", "days": 2, "late": "manager", "reject": "stop", "when": None, **more}


DEFAULT_STEPS = {
    "leave": [_step("manager"), _step("hr", days=3, late="ceo", when={"fact": "days", "least": 3})],
    "correction": [_step("manager")],
    "other": [_step("manager")],
}


async def steps_of(kind: str) -> list[dict]:
    saved = await db.approval_steps.find_one({"kind": kind}, {"_id": 0, "steps": 1})
    return saved["steps"] if saved else DEFAULT_STEPS[kind]


# --- Who is asked ---
async def _working(query: dict) -> set[str]:
    return set(await db.users.distinct("user_id", {"$and": [ON_TEAM, {"work_paused_at": None}, query]}))


async def _manager_of(user_id: str) -> Optional[str]:
    return (await db.employees.find_one({"user_id": user_id}, {"_id": 0, "manager_id": 1}) or {}).get("manager_id")


async def _ask(a: dict, uid: str) -> tuple[str, set[str]]:
    who, label = a["who"], LABELS.get(a["who"], "")
    if who == "manager":
        ids = {await _manager_of(uid)}
    elif who == "department_head":
        place = (await db.employees.find_one({"user_id": uid}, {"_id": 0, "department_id": 1}) or {}).get("department_id")
        ids = {(await db.departments.find_one({"id": place}, {"_id": 0, "head_id": 1}) or {}).get("head_id")}
    elif who == "hr":
        ids = await _working({"admin_role": {"$in": HR_ROLES}})
    elif who == "role":
        ids, label = await _working({"admin_role": a["id"]}), (await all_roles()).get(a["id"], {}).get("name", "Role")
    elif who == "person":
        ids, label = {a["id"]}, "Chosen person"
    else:
        ids = {await owner_id()}
    ids = await _working({"user_id": {"$in": [i for i in ids if i and i != uid]}})
    if not ids:  # nobody has this job now, or it is the person asking: never let a request get lost
        ids = {i for i in (await owner_id(),) if i and i != uid}
        label = f"{label}, answered by the CEO" if who != "ceo" else label
    return label, ids


async def _slots(step: dict, uid: str, already: list[str]) -> list[dict]:
    """One slot for each approver. Someone who already said yes in this round is not asked twice."""
    out = []
    for a in step["approvers"]:
        label, ids = await _ask(a, uid)
        if ids:
            out.append({"label": label, "user_ids": sorted(ids), "by": next((x for x in already if x in ids), None)})
    return out


def _skipped(step: dict, facts: dict) -> bool:
    return bool(step["when"]) and facts.get(step["when"]["fact"], 0) < step["when"]["least"]


def _finished(step: dict, slots: list[dict]) -> bool:
    done = [bool(s["by"]) for s in slots]
    return not done or (any(done) if step["need"] == "any" else all(done))


async def _next(r: dict, at: int) -> dict:
    """The fields that put the request at the next step that really needs somebody, or that approve it."""
    for i in range(at, len(r["steps"])):
        step = r["steps"][i]
        if _skipped(step, r["facts"]):
            continue
        slots = await _slots(step, r["user_id"], r["yes"])
        if not _finished(step, slots):
            return {"status": "open", "at": i, "slots": slots, "due_at": utcnow() + timedelta(days=step["days"]), "late_done": False}
    # Approved leave keeps its key, so the same days cannot be asked for again.
    return {"status": "approved", "slots": [], "due_at": None, "closed_at": utcnow(), **({} if r["kind"] == "leave" else {"key": r["id"]})}


async def plan(steps: list[dict], uid: str, facts: dict) -> list[dict]:
    """What would happen, in words, without sending anything."""
    out, yes = [], []
    for s in steps:
        rule = s["when"] and (f"Only for {s['when']['least']:g} days or more" if s["when"]["fact"] == "days" else f"Only for ₹{s['when']['least']:g} or more")
        if _skipped(s, facts):
            out.append({"asked": False, "people": [LABELS.get(a["who"]) or (await work_name(a["id"]) if a["who"] == "person" else (await all_roles()).get(a["id"], {}).get("name", "Role")) for a in s["approvers"]], "text": f"{rule}. Not needed now."})
            continue
        slots = await _slots(s, uid, yes)
        if _finished(s, slots):
            out.append({"asked": False, "people": [x["label"] for x in slots] or ["Nobody"], "text": "The same person, so not asked twice" if slots else "Nobody is above this person, so it is approved by itself"})
            continue
        names = [" or ".join([await work_name(i) for i in x["user_ids"][:3]] + (["others"] if len(x["user_ids"]) > 3 else [])) for x in slots]
        both = "" if len(slots) == 1 else " Everyone must say yes." if s["need"] == "all" else " One yes is enough."
        out.append({"asked": True, "people": names, "text": f"{', '.join(x['label'] for x in slots)}. {s['days']} {'day' if s['days'] == 1 else 'days'} to answer.{both}"})
        yes += [x["user_ids"][0] for x in slots if len(x["user_ids"]) == 1]
    return out


# --- Answering for someone who is away ---
async def answering_for(user_id: str) -> set[str]:
    day = today().isoformat()
    return {user_id} | set(await db.approval_away.distinct("user_id", {"to": user_id, "first": {"$lte": day}, "last": {"$gte": day}}))


async def _tell(r: dict, title: str) -> None:
    waiting = {i for s in r["slots"] if not s["by"] for i in s["user_ids"]}
    day = today().isoformat()
    waiting |= set(await db.approval_away.distinct("to", {"user_id": {"$in": list(waiting)}, "first": {"$lte": day}, "last": {"$gte": day}}))
    for i in waiting - {r["user_id"]}:
        await notify(i, "request", title, r["title"], f"/admin/approvals/{r['id']}")


# --- Life of a request ---
def _event(who: str, action: str, note: Optional[str] = None) -> dict:
    return {"at": utcnow(), "who": who, "action": action, "note": note or None}


async def load(request_id: str) -> dict:
    r = await db.work_requests.find_one({"id": request_id}, {"_id": 0})
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")
    return r


async def _write(r: dict, change: dict, event: Optional[dict] = None) -> bool:
    update: dict = {"$set": change, "$inc": {"v": 1}}
    if event:
        update["$push"] = {"history": event}
    return bool((await db.work_requests.update_one({"id": r["id"], "v": r["v"]}, update)).modified_count)


async def _after(r: dict) -> None:
    """Told once the change is saved: the next approvers, or the person who asked."""
    from company.kinds import KINDS

    if r["status"] == "open":
        await _tell(r, f"{await work_name(r['user_id'])} needs your answer")
    elif r["status"] == "approved":
        if not r.get("applied"):
            await KINDS[r["kind"]].approved(r)
            await db.work_requests.update_one({"id": r["id"]}, {"$set": {"applied": True}})
        await notify(r["user_id"], "request", "Your request is approved", r["title"], f"/admin/approvals/{r['id']}")


async def send(kind: str, uid: str, built: dict) -> dict:
    r = {"id": str(uuid.uuid4()), "kind": kind, "user_id": uid, **built, "steps": await steps_of(kind), "yes": [], "history": [_event(await work_name(uid), "Sent")],
         "round": 1, "v": 1, "at": 0, "created_at": utcnow()}
    r |= await _next(r, 0)
    if r["status"] == "approved":
        r["history"].append(_event("The system", "Approved by itself, no step was needed"))
    await db.work_requests.insert_one(dict(r))
    await _after(r)
    return r


async def send_again(r: dict, built: dict) -> dict:
    fresh = {**r, **built, "yes": [], "round": r["round"] + 1}
    fresh |= await _next(fresh, 0)
    if not await _write(r, {k: v for k, v in fresh.items() if k not in ("id", "v", "history")}, _event(await work_name(r["user_id"]), "Changed and sent again")):
        raise HTTPException(status_code=409, detail="This request changed. Open it again.")
    await _after(fresh)
    return fresh


async def my_slots(r: dict, user_id: str, role: str) -> list[int]:
    """Which open places this person may fill. The CEO may always answer, never for themselves."""
    if r["status"] != "open" or r["user_id"] == user_id:
        return []
    ids = await answering_for(user_id)
    return [i for i, s in enumerate(r["slots"]) if not s["by"] and (role == OWNER or ids & set(s["user_ids"]))]


SAID = {"approve": "Approved", "reject": "Rejected", "changes": "Asked for changes"}


async def decide(request_id: str, user: dict, action: str, note: str, sending: int) -> dict:
    uid = user["user_id"]
    if action != "approve" and len(note) < 3:
        raise HTTPException(status_code=422, detail="Write a short reason, so the person knows what to do")
    for _ in range(5):
        r = await load(request_id)
        if r["user_id"] == uid:
            raise HTTPException(status_code=403, detail="You cannot answer your own request")
        if r["status"] != "open" or r["round"] != sending:
            raise HTTPException(status_code=409, detail="This request was already answered or changed. Open it again.")
        places = await my_slots(r, uid, user["role"])
        if not places:
            raise HTTPException(status_code=403, detail="This request is not waiting for you")
        step, name = r["steps"][r["at"]], await work_name(uid)
        covered = {i for p in places for i in r["slots"][p]["user_ids"]}
        for_whom = "" if uid in covered or user["role"] == OWNER else f" for {await work_name(sorted(covered & await answering_for(uid))[0])}"
        if action == "approve":
            slots = [{**s, "by": uid} if i in places else s for i, s in enumerate(r["slots"])]
            change = {"slots": slots, "yes": [*r["yes"], uid]}
            if _finished(step, slots):
                change |= await _next({**r, **change}, r["at"] + 1)
        elif action == "changes" or step["reject"] == "back":
            change = {"status": "changes", "slots": [], "due_at": None}
        else:
            change = {"status": "rejected", "slots": [], "due_at": None, "closed_at": utcnow(), "key": r["id"]}
        if not await _write(r, change, _event(name, SAID[action] + for_whom, note)):
            continue
        fresh = {**r, **change}
        await log(uid, f"{SAID[action]}{for_whom}: {r['title']}, {await work_name(r['user_id'])}", "approvals", r["user_id"])
        if fresh["status"] in ("changes", "rejected"):
            await notify(r["user_id"], "declined", "Your request needs changes" if fresh["status"] == "changes" else "Your request is rejected", f"{r['title']}. {note}"[:200], f"/admin/approvals/{r['id']}")
        elif fresh["status"] == "approved" or fresh["at"] != r["at"]:
            await _after(fresh)
        return fresh
    raise HTTPException(status_code=409, detail="Someone else is answering now. Try again.")


async def cancel(r: dict, who: str) -> None:
    if not await _write(r, {"status": "cancelled", "due_at": None, "closed_at": utcnow(), "key": r["id"], "slots": []}, _event(who, "Cancelled")):
        raise HTTPException(status_code=409, detail="This request changed. Open it again.")
    told = {i for s in r["slots"] for i in s["user_ids"]} | set(r["yes"])
    for i in told - {r["user_id"]}:
        await notify(i, "cancelled", "A request was cancelled", f"{r['title']}, {await work_name(r['user_id'])}", f"/admin/approvals/{r['id']}")


async def give(r: dict, user: dict, to: str) -> None:
    """Hands only this one request to somebody else."""
    uid = user["user_id"]
    places = await my_slots(r, uid, user["role"])
    if not places:
        raise HTTPException(status_code=403, detail="This request is not waiting for you")
    if to in (uid, r["user_id"]) or not await access_of(to):
        raise HTTPException(status_code=422, detail="Choose someone else who works here now")
    slots = [{**s, "user_ids": [to]} if i in places else s for i, s in enumerate(r["slots"])]
    if not await _write(r, {"slots": slots}, _event(await work_name(uid), f"Gave it to {await work_name(to)}")):
        raise HTTPException(status_code=409, detail="This request changed. Open it again.")
    await log(uid, f"Gave a request to {await work_name(to)}: {r['title']}", "approvals", r["user_id"])
    await notify(to, "request", f"{await work_name(uid)} asks you to answer", r["title"], f"/admin/approvals/{r['id']}")


async def waiting_query(user_id: str) -> dict:
    return {"status": "open", "user_id": {"$ne": user_id}, "slots": {"$elemMatch": {"by": None, "user_ids": {"$in": sorted(await answering_for(user_id))}}}}


async def tidy() -> None:
    """Runs when people look at the portal: late answers go up, and an approval cut off by a restart is finished."""
    async for r in db.work_requests.find({"status": "open", "late_done": False, "due_at": {"$lt": utcnow()}}, {"_id": 0}).limit(20):
        late, slots = r["steps"][r["at"]]["late"], []
        for s in r["slots"]:
            more: set = set()
            if not s["by"] and late == "manager":
                more = await _working({"user_id": {"$in": [m for i in s["user_ids"] if (m := await _manager_of(i)) and m != r["user_id"]]}})
            if not s["by"] and late != "wait" and not more:
                more = {i for i in (await owner_id(),) if i and i != r["user_id"]}
            slots.append({**s, "user_ids": sorted({*s["user_ids"], *more})})
        if await _write(r, {"late_done": True, "slots": slots}, _event("The system", "Late: reminder sent" if late == "wait" else "Late: also sent to the next person")):
            await _tell({**r, "slots": slots}, "A request is late")
    async for r in db.work_requests.find({"status": "approved", "applied": {"$ne": True}, "closed_at": {"$lt": utcnow() - timedelta(minutes=2)}}, {"_id": 0}).limit(20):
        await _after(r)


async def person_left(user_id: str) -> None:
    """Their own open requests end; what waited for them goes to their manager or the CEO. Called before the record changes."""
    async for r in db.work_requests.find({"user_id": user_id, "status": {"$in": ["open", "changes"]}}, {"_id": 0}):
        await db.work_requests.update_one({"id": r["id"]}, {"$set": {"status": "cancelled", "due_at": None, "closed_at": utcnow(), "key": r["id"], "slots": []}, "$inc": {"v": 1}, "$push": {"history": _event("The system", "Cancelled, this person left")}})
    boss = await _manager_of(user_id) or await owner_id()
    async for r in db.work_requests.find({"status": "open", "slots.user_ids": user_id}, {"_id": 0}):
        instead = boss if boss != r["user_id"] else await owner_id()
        slots = [{**s, "user_ids": rest if (rest := [i for i in s["user_ids"] if i != user_id]) else [instead]} for s in r["slots"]]
        if await _write(r, {"slots": slots}, _event("The system", f"{await work_name(user_id)} left, so it moved on")):
            await _tell({**r, "slots": slots}, "A request moved to you")
    await db.approval_away.delete_many({"$or": [{"user_id": user_id}, {"to": user_id}]})

