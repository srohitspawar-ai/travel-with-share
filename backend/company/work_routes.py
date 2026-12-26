"""Approvals, leave and attendance. Everybody may use their own; seeing or changing for others needs a permission."""

import csv
import io
import re
import uuid
from calendar import monthrange
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.errors import DuplicateKeyError

from company import approvals, attendance
from company.access import OWNER, all_roles, can, staff_user
from company.approvals import DEFAULT_STEPS, steps_of
from company.kinds import ACTIVE, KINDS, build, leave_used
from company.models import Person
from company.office import change_office, office, today
from company.people import everyone, work_name
from company.routes import _safe
from company.scope import visible_ids
from company.work_models import (Away, AwayOut, Comment, Decide, Event, Give, Holiday, KindId, LeaveLeft, LeaveRow, LeaveTypes, MyMonth, Office, OfficeTime, Preview, RequestCreate,
                                RequestDetail, RequestRow, Resend, Slot, Steps, TeamDay, TrySteps, Workflow)
from lib.admin import log
from lib.db import db
from models.rides import as_utc, utcnow

router = APIRouter(prefix="/company", tags=["approvals, leave and attendance"])
MONTH = Query(pattern=r"^20\d\d-(0[1-9]|1[0-2])$")


def _month(text: str) -> tuple[date, date]:
    y, m = map(int, text.split("-"))
    return date(y, m, 1), date(y, m, monthrange(y, m)[1])


async def _person(user_id: str) -> Person:
    return Person(user_id=user_id, name=await work_name(user_id))


# --- Requests ---
async def _row(r: dict, user: dict) -> dict:
    waiting = [" or ".join([await work_name(i) for i in s["user_ids"][:3]]) for s in r["slots"] if not s["by"]]
    return {"id": r["id"], "kind": r["kind"], "title": r["title"], "text": r["data"].get("reason") or None, "person": await _person(r["user_id"]), "status": r["status"], "created_at": as_utc(r["created_at"]),
            "due_at": as_utc(r["due_at"]) if r.get("due_at") else None, "waiting_for": waiting, "round": r["round"], "can_decide": bool(await approvals.my_slots(r, user["user_id"], user["role"])),
            "mine": r["user_id"] == user["user_id"]}


async def _may_read(r: dict, user: dict) -> bool:
    uid = user["user_id"]
    if user["role"] == OWNER or r["user_id"] == uid or uid in r["yes"] or uid in r.get("answered", []) or await approvals.my_slots(r, uid, user["role"]):
        return True
    if "approvals:view" not in user["permissions"]:
        return False
    reach = await visible_ids(user)
    return reach is None or r["user_id"] in reach


async def _readable(request_id: str, user: dict) -> dict:
    r = await approvals.load(request_id)
    if not await _may_read(r, user):
        raise HTTPException(status_code=404, detail="Request not found")
    return r


async def _detail(r: dict, user: dict) -> RequestDetail:
    slots = [Slot(label=s["label"], names=[await work_name(i) for i in s["user_ids"][:6]], done_by=await work_name(s["by"]) if s["by"] else None) for s in r["slots"]]
    return RequestDetail(**await _row(r, user), data=r["data"], step=r["at"] + 1, steps_total=len(r["steps"]), slots=slots, history=[Event(**{**e, "at": as_utc(e["at"])}) for e in r["history"]],
                         can_cancel=_can_cancel(r, user))


def _can_cancel(r: dict, user: dict) -> bool:
    """Approved leave can be given back until it starts."""
    if r["user_id"] != user["user_id"]:
        return False
    return r["status"] in ("open", "changes") or (r["status"] == "approved" and r["kind"] == "leave" and r["dates"][0] > today().isoformat())


@router.get("/requests", response_model=list[RequestRow])
async def requests(tab: str = Query("waiting", pattern="^(waiting|mine|done|all)$"), user: dict = Depends(staff_user)):
    uid = user["user_id"]
    if tab == "waiting":
        await approvals.tidy()
        query = await approvals.waiting_query(uid)
    elif tab == "mine":
        query = {"user_id": uid}
    elif tab == "done":
        query = {"answered": uid}
    else:
        if "approvals:view" not in user["permissions"]:
            raise HTTPException(status_code=403, detail="This is not part of your work. Ask your admin.")
        reach = await visible_ids(user)
        query = {} if reach is None else {"user_id": {"$in": sorted(reach)}}
    docs = await db.work_requests.find(query, {"_id": 0}).sort([("due_at", 1)] if tab == "waiting" else [("created_at", -1)]).to_list(100)
    return [await _row(r, user) for r in docs]


@router.post("/requests/preview", response_model=Preview)
async def preview(body: RequestCreate, request_id: str = Query("", max_length=60), user: dict = Depends(staff_user)):
    """What will be sent and who will answer, before it is sent."""
    b = await build(body.kind, user["user_id"], body.data, request_id or None)
    return Preview(title=b["title"], steps=await approvals.plan(await steps_of(body.kind), user["user_id"], b["facts"]))


@router.post("/requests", response_model=RequestDetail, status_code=201)
async def create(body: RequestCreate, user: dict = Depends(staff_user)):
    built = await build(body.kind, user["user_id"], body.data)
    try:
        r = await approvals.send(body.kind, user["user_id"], {**built, "key": built["key"] or str(uuid.uuid4())})
    except DuplicateKeyError:  # the button was pressed twice
        raise HTTPException(status_code=409, detail="You already sent this request") from None
    return await _detail(r, user)


@router.get("/requests/{request_id}", response_model=RequestDetail)
async def one(request_id: str, user: dict = Depends(staff_user)):
    return await _detail(await _readable(request_id, user), user)


@router.post("/requests/{request_id}/decide", response_model=RequestDetail)
async def decide(request_id: str, body: Decide, user: dict = Depends(staff_user)):
    r = await _readable(request_id, user)
    r = await approvals.decide(r["id"], user, body.action, body.note, body.round)
    await db.work_requests.update_one({"id": r["id"]}, {"$addToSet": {"answered": user["user_id"]}})
    return await _detail(await approvals.load(r["id"]), user)


@router.put("/requests/{request_id}", response_model=RequestDetail)
async def send_again(request_id: str, body: Resend, user: dict = Depends(staff_user)):
    r = await _readable(request_id, user)
    if r["user_id"] != user["user_id"] or r["status"] != "changes":
        raise HTTPException(status_code=409, detail="Only a request that needs changes can be sent again")
    built = await build(r["kind"], user["user_id"], body.data, r["id"])
    try:
        await approvals.send_again(r, {**built, "key": built["key"] or r["key"]})
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="You already have a request for this") from None
    return await _detail(await approvals.load(r["id"]), user)


@router.post("/requests/{request_id}/cancel", status_code=204)
async def cancel(request_id: str, user: dict = Depends(staff_user)):
    r = await _readable(request_id, user)
    if not _can_cancel(r, user):
        raise HTTPException(status_code=409, detail="This request can no longer be cancelled")
    await approvals.cancel(r, await work_name(user["user_id"]))
    await log(user["user_id"], f"Cancelled their request: {r['title']}", "approvals", user["user_id"])


@router.post("/requests/{request_id}/comment", status_code=204)
async def comment(request_id: str, body: Comment, user: dict = Depends(staff_user)):
    r = await _readable(request_id, user)
    name = await work_name(user["user_id"])
    await db.work_requests.update_one({"id": r["id"]}, {"$push": {"history": {"at": utcnow(), "who": name, "action": "Wrote", "note": body.text}}})
    others = {r["user_id"], *(i for s in r["slots"] if not s["by"] for i in s["user_ids"])} - {user["user_id"]}
    for i in others:
        await approvals.notify(i, "message", f"{name} wrote on a request", f"{r['title']}: {body.text}"[:200], f"/admin/approvals/{r['id']}")


@router.post("/requests/{request_id}/give", status_code=204)
async def give(request_id: str, body: Give, user: dict = Depends(staff_user)):
    await approvals.give(await _readable(request_id, user), user, body.user_id)


@router.get("/colleagues", response_model=list[Person])
async def colleagues(user: dict = Depends(staff_user)):
    """Names only, to choose who answers instead of you."""
    return [Person(user_id=r["user_id"], name=r["name"]) for r in await everyone() if r["user_id"] != user["user_id"] and not r["paused"]]


@router.get("/away", response_model=AwayOut | None)
async def away(user: dict = Depends(staff_user)):
    d = await db.approval_away.find_one({"user_id": user["user_id"], "last": {"$gte": today().isoformat()}}, {"_id": 0})
    return AwayOut(to=await _person(d["to"]), first=d["first"], last=d["last"]) if d else None


@router.put("/away", status_code=204)
async def set_away(body: Away, user: dict = Depends(staff_user)):
    """While this person is away, someone else may answer what waits for them."""
    if body.to == user["user_id"] or not await approvals.access_of(body.to):
        raise HTTPException(status_code=422, detail="Choose someone else who works here now")
    if body.last < today():
        raise HTTPException(status_code=422, detail="Choose dates that are not over")
    await db.approval_away.update_one({"user_id": user["user_id"]}, {"$set": {"to": body.to, "first": body.first.isoformat(), "last": body.last.isoformat()}}, upsert=True)
    await log(user["user_id"], f"{await work_name(body.to)} answers for them from {body.first:%d %b} to {body.last:%d %b}", "approvals", user["user_id"])
    await approvals.notify(body.to, "request", f"You answer for {await work_name(user['user_id'])}", f"{body.first:%d %b} to {body.last:%d %b}", "/admin/approvals")


@router.delete("/away", status_code=204)
async def not_away(user: dict = Depends(staff_user)):
    await db.approval_away.delete_one({"user_id": user["user_id"]})


# --- The steps, changed by the CEO or whoever the CEO allows ---
async def _workflow(kind: str) -> Workflow:
    d = await db.approval_steps.find_one({"kind": kind}, {"_id": 0}) or {}
    return Workflow(kind=kind, name=KINDS[kind].name, facts=list(KINDS[kind].facts), steps=await steps_of(kind), changed=bool(d), changed_by=d.get("by"), changed_at=as_utc(d["at"]) if d else None)


async def _check_steps(kind: str, steps: list) -> list[dict]:
    roles = await all_roles()
    for s in steps:
        if s.when and s.when.fact not in KINDS[kind].facts:
            raise HTTPException(status_code=422, detail="This condition does not fit this kind of request")
        for a in s.approvers:
            if a.who == "person" and not (a.id and await approvals.access_of(a.id)):
                raise HTTPException(status_code=422, detail="Choose a person who works here now")
            if a.who == "role" and a.id not in roles:
                raise HTTPException(status_code=422, detail="Choose a role from the list")
    return [s.model_dump() for s in steps]


@router.get("/approval-steps", response_model=list[Workflow])
async def workflows(user: dict = Depends(can("approvals:manage"))):
    return [await _workflow(k) for k in KINDS]


@router.put("/approval-steps/{kind}", response_model=Workflow)
async def save_steps(kind: KindId, body: Steps, user: dict = Depends(can("approvals:manage"))):
    steps = await _check_steps(kind, body.steps)
    await db.approval_steps.update_one({"kind": kind}, {"$set": {"steps": steps, "by": await work_name(user["user_id"]), "at": utcnow()}}, upsert=True)
    await log(user["user_id"], f"Changed the approval steps for {KINDS[kind].name.lower()} ({len(steps)})", "access")
    return await _workflow(kind)


@router.delete("/approval-steps/{kind}", response_model=Workflow)
async def usual_steps(kind: KindId, user: dict = Depends(can("approvals:manage"))):
    await db.approval_steps.delete_one({"kind": kind})
    await log(user["user_id"], f"Put back the usual approval steps for {KINDS[kind].name.lower()}", "access")
    return await _workflow(kind)


@router.post("/approval-steps/{kind}/try", response_model=Preview)
async def try_steps(kind: KindId, body: TrySteps, user: dict = Depends(can("approvals:manage"))):
    steps = await _check_steps(kind, body.steps)
    if not await approvals.access_of(body.user_id):
        raise HTTPException(status_code=422, detail="Choose a person who works here now")
    return Preview(title=KINDS[kind].name, steps=await approvals.plan(steps, body.user_id, dict(body.facts)))


assert set(DEFAULT_STEPS) == set(KINDS)


# --- Leave ---
@router.get("/leave", response_model=list[LeaveLeft])
async def my_leave(year: int | None = Query(default=None, ge=2020, le=2100), user: dict = Depends(staff_user)):
    used = await leave_used(user["user_id"], year or today().year)
    out = []
    for t in (await office())["leave_types"]:
        u = used.get(t["id"], {"used": 0, "waiting": 0})
        out.append(LeaveLeft(**t, **u, left=None if t["days"] is None else max(t["days"] - u["used"] - u["waiting"], 0)))
    return out


@router.get("/leave/team", response_model=list[LeaveRow])
async def team_leave(month: str = MONTH, user: dict = Depends(can("leave:view"))):
    """Who is away. The kind of leave and the reason stay between the person and those who answer."""
    first, last = _month(month)
    query = {"kind": "leave", "status": {"$in": ACTIVE}, "dates": {"$elemMatch": {"$gte": first.isoformat(), "$lte": last.isoformat()}}}
    reach = await visible_ids(user)
    if reach is not None:
        query["user_id"] = {"$in": sorted(reach)}
    docs = await db.work_requests.find(query, {"_id": 0}).sort("data.start", 1).to_list(300)
    return [LeaveRow(person=await _person(r["user_id"]), start=r["data"]["start"], end=r["data"]["end"], days=r["facts"]["days"], status=r["status"]) for r in docs]


@router.put("/leave/types", response_model=Office)
async def leave_types(body: LeaveTypes, user: dict = Depends(can("leave:manage"))):
    names = [t.name.lower() for t in body.types]
    if len(set(names)) != len(names):
        raise HTTPException(status_code=422, detail="Two kinds have the same name")
    old = {t["id"] for t in (await office())["leave_types"]}
    types = [{"id": t.id if t.id in old else re.sub(r"[^a-z0-9]+", "-", t.name.lower()).strip("-")[:30] + "-" + uuid.uuid4().hex[:4], "name": t.name, "days": t.days} for t in body.types]
    await change_office(leave_types=types)
    await log(user["user_id"], "Changed the leave days: " + ", ".join(f"{t['name']} {'no limit' if t['days'] is None else format(t['days'], 'g')}" for t in types), "access")
    return Office(**await office())


# --- Attendance ---
async def _my_row(user: dict) -> dict:
    return next(r for r in await everyone({user["user_id"]}))


@router.get("/attendance", response_model=MyMonth)
async def my_attendance(month: str = MONTH, user: dict = Depends(staff_user)):
    row, now = await _my_row(user), today()
    first, last = _month(month)
    days = (await attendance.days_of([row], first, last))[row["user_id"]]
    return MyMonth(today=(await attendance.days_of([row], now, now))[row["user_id"]][0], days=days, **attendance.totals(days))


@router.post("/attendance/in", status_code=204)
async def check_in(user: dict = Depends(staff_user)):
    await attendance.check_in(user["user_id"])


@router.post("/attendance/out", status_code=204)
async def check_out(user: dict = Depends(staff_user)):
    await attendance.check_out(user["user_id"])


async def _team(user: dict) -> list[dict]:
    return [r for r in await everyone(await visible_ids(user)) if r["role"] != OWNER]


@router.get("/attendance/team", response_model=list[TeamDay])
async def team_attendance(day: date, user: dict = Depends(can("attendance:view"))):
    rows = await _team(user)
    days = await attendance.days_of(rows, day, day)
    return [TeamDay(person=Person(user_id=r["user_id"], name=r["name"]), role_name=r["role_name"], today=days[r["user_id"]][0]) for r in rows]


@router.get("/attendance.csv")
async def download_attendance(month: str = MONTH, user: dict = Depends(can("attendance:export"))) -> Response:
    rows, (first, last) = await _team(user), _month(month)
    days = await attendance.days_of(rows, first, last)
    out = io.StringIO()
    sheet = csv.writer(out)
    sheet.writerow(["Number", "Name", "Role", "Days worked", "Hours", "Late days", "Leave days", "Days not in", "Forgot to check out"])
    for r in rows:
        t = attendance.totals(days[r["user_id"]])
        sheet.writerow([_safe(r["code"]), _safe(r["name"]), _safe(r["role_name"]), t["worked"], round(t["minutes"] / 60, 1), t["late"], t["leave"], t["absent"], sum(d["state"] == "forgot" for d in days[r["user_id"]])])
    await log(user["user_id"], f"Downloaded attendance for {month} ({len(rows)} people)", "access")
    return Response("\ufeff" + out.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="attendance-{month}.csv"'})


# --- Office time and holidays ---
@router.get("/office", response_model=Office)
async def get_office(user: dict = Depends(staff_user)):
    return Office(**await office())


@router.put("/office", response_model=Office)
async def set_office(body: OfficeTime, user: dict = Depends(can("attendance:manage"))):
    await change_office(**body.model_dump())
    await log(user["user_id"], f"Changed the office time to {body.start} to {body.end}", "access")
    return Office(**await office())


@router.post("/holidays", response_model=Office, status_code=201)
async def add_holiday(body: Holiday, user: dict = Depends(can("attendance:manage"))):
    day = body.day.isoformat()
    rules = await office()
    if any(h["day"] == day for h in rules["holidays"]):
        raise HTTPException(status_code=409, detail="This day is a holiday already")
    if len(rules["holidays"]) >= 200:
        raise HTTPException(status_code=422, detail="Remove old holidays first")
    await db.company_settings.update_one({"_id": "office", "holidays.day": {"$ne": day}}, {"$push": {"holidays": {"day": day, "name": body.name}}})
    await log(user["user_id"], f"Added the holiday {body.name}, {body.day:%d %b %Y}", "access")
    return Office(**await office())


@router.delete("/holidays/{day}", response_model=Office)
async def remove_holiday(day: date, user: dict = Depends(can("attendance:manage"))):
    await db.company_settings.update_one({"_id": "office"}, {"$pull": {"holidays": {"day": day.isoformat()}}})
    await log(user["user_id"], f"Removed the holiday on {day:%d %b %Y}", "access")
    return Office(**await office())
