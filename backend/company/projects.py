"""Projects and tasks. A bug is a task of kind "bug".

Who sees what: the people in a project see all of it. A task outside a project belongs to the person who does it,
the person who gave it, and whoever may see that employee. `projects:view` opens every project, `projects:manage` changes them."""

import uuid
from datetime import date
from typing import Optional

from fastapi import HTTPException
from pymongo import ReturnDocument

from company.access import access_of
from company.office import today
from company.people import owner_id, work_name
from company.scope import visible_ids
from lib.db import db
from lib.notify import notify
from models.rides import utcnow

STATES = {"todo": "To do", "doing": "Doing", "testing": "Testing", "done": "Done"}
KINDS = {"task": "Task", "bug": "Bug", "feature": "Feature", "design": "Design"}


def event(by: Optional[str], action: str, note: Optional[str] = None, about: Optional[str] = None) -> dict:
    """`by` and `about` are people; "{}" in the action becomes the name of `about` when it is read. No `by`: the system."""
    return {"at": utcnow(), "by": by, "action": action, "note": note, "about": about}


def in_project(p: dict, uid: str) -> bool:
    return uid == p["lead_id"] or uid in p["member_ids"]


def runs(p: Optional[dict], user: dict) -> bool:
    """May change the project and any of its tasks."""
    return bool(p) and ("projects:manage" in user["permissions"] or p["lead_id"] == user["user_id"])


async def load_project(project_id: str, user: dict) -> dict:
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p or not (in_project(p, user["user_id"]) or "projects:view" in user["permissions"]):
        raise HTTPException(status_code=404, detail="Project not found")
    return p


async def load_task(task_id: str, user: dict) -> tuple[dict, Optional[dict]]:
    """The task and its project, only for somebody who may see it."""
    t = await db.work_tasks.find_one({"id": task_id}, {"_id": 0})
    uid = user["user_id"]
    if t and t["project_id"]:
        p = await db.projects.find_one({"id": t["project_id"]}, {"_id": 0})
        if p and (in_project(p, uid) or "projects:view" in user["permissions"]):
            return t, p
    elif t:
        if uid in (t["person_id"], t["created_by"]):
            return t, None
        reach = await visible_ids(user) if user["scope"] != "own" else {uid}
        if reach is None or t["person_id"] in reach:
            return t, None
    raise HTTPException(status_code=404, detail="Task not found")


def may_edit(t: dict, p: Optional[dict], user: dict) -> bool:
    return user["user_id"] in (t["person_id"], t["created_by"]) or runs(p, user)


def may_move(t: dict, p: Optional[dict], user: dict) -> bool:
    return may_edit(t, p, user) or (bool(p) and in_project(p, user["user_id"]))


def may_delete(t: dict, p: Optional[dict], user: dict) -> bool:
    return t["created_by"] == user["user_id"] or runs(p, user)


async def can_get(p: Optional[dict], user: dict) -> Optional[set[str]]:
    """Who this person may give a task to. None: anyone who works here."""
    if p:
        return {p["lead_id"], *p["member_ids"]}
    return await visible_ids(user) if user["scope"] != "own" else {user["user_id"]}


async def check_person(person_id: Optional[str], p: Optional[dict], user: dict) -> None:
    if not person_id:
        if not p:
            raise HTTPException(status_code=422, detail="Choose who does it")
        return
    allowed = await can_get(p, user)
    if (allowed is not None and person_id not in allowed) or not await access_of(person_id):
        raise HTTPException(status_code=422, detail="Choose somebody from this project" if p else "Choose yourself or somebody in your team")


async def check_members(lead_id: str, member_ids: list[str], old: frozenset = frozenset()) -> list[str]:
    """People who are in it already may stay, even while their account is paused."""
    for i in {lead_id, *member_ids} - old:
        if not await access_of(i):
            raise HTTPException(status_code=422, detail="Choose people who work here now")
    return sorted(set(member_ids) - {lead_id})


async def next_number() -> int:
    row = await db.counters.find_one_and_update({"_id": "task"}, {"$inc": {"n": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return row["n"]


async def new_task(body: dict, p: Optional[dict], uid: str) -> dict:
    now = utcnow()
    t = {"id": str(uuid.uuid4()), "number": await next_number(), **body, "status": "todo", "created_by": uid, "created_at": now, "updated_at": now, "done_at": None,
         "history": [event(uid, "Reported the bug" if body["kind"] == "bug" else "Added the task")]}
    await db.work_tasks.insert_one(dict(t))
    if t["person_id"]:
        await tell_person(t, uid)
    elif p:
        await tell(p["lead_id"], uid, f"New {KINDS[t['kind']].lower()} in {p['name']}", t)
    return t


async def tell(to: Optional[str], by: str, title: str, t: dict) -> None:
    if to and to != by:
        await notify(to, "request", title, t["title"], f"/admin/tasks/{t['id']}")


async def tell_person(t: dict, by: str) -> None:
    await tell(t["person_id"], by, f"{await work_name(by)} gave you a {KINDS[t['kind']].lower()}", t)


async def let_go(query: dict, why: str) -> None:
    """Takes open tasks off a person, so that nothing waits for somebody who is not there."""
    await db.work_tasks.update_many({**query, "status": {"$ne": "done"}}, {"$set": {"person_id": None, "updated_at": utcnow()}, "$push": {"history": event(None, why)}})


async def person_left(user_id: str) -> None:
    """Called before the employee record changes, while their manager is still known."""
    boss = (await db.employees.find_one({"user_id": user_id}, {"_id": 0, "manager_id": 1}) or {}).get("manager_id") or await owner_id()
    name = await work_name(user_id)
    open_alone = {"person_id": user_id, "project_id": None, "status": {"$ne": "done"}}
    moved = await db.work_tasks.count_documents(open_alone)
    await db.work_tasks.update_many(open_alone, {"$set": {"person_id": boss, "updated_at": utcnow()}, "$push": {"history": event(None, "{} left, so it moved to their manager", about=user_id)}})
    if moved and boss:
        await notify(boss, "request", f"{name} left", f"{moved} open {'task' if moved == 1 else 'tasks'} moved to you", "/admin/tasks")
    await let_go({"person_id": user_id}, "The person left, nobody does it now")
    async for p in db.projects.find({"lead_id": user_id}, {"_id": 0}):
        await db.projects.update_one({"id": p["id"]}, {"$set": {"lead_id": boss}, "$pull": {"member_ids": boss}})
        if boss:
            await notify(boss, "request", "You lead a project now", p["name"], f"/admin/projects/{p['id']}")
    await db.projects.update_many({"member_ids": user_id}, {"$pull": {"member_ids": user_id}})


async def forget_person(user_id: str) -> None:
    """The account is deleted: what they wrote on tasks goes, the work itself stays."""
    async for t in db.work_tasks.find({"history": {"$elemMatch": {"by": user_id, "note": {"$ne": None}}}}, {"_id": 0, "id": 1, "history": 1}):
        kept = [{**e, "note": "(message removed)"} if e["by"] == user_id and e["note"] else e for e in t["history"]]
        await db.work_tasks.update_one({"id": t["id"]}, {"$set": {"history": kept}})


def late(t: dict) -> bool:
    return t["status"] != "done" and bool(t["due"]) and t["due"] < today().isoformat()


async def due_count(user_id: str) -> int:
    """Open tasks for today or already late: the number beside "Tasks"."""
    return await db.work_tasks.count_documents({"person_id": user_id, "status": {"$ne": "done"}, "due": {"$ne": None, "$lte": today().isoformat()}})


def iso(d: Optional[date]) -> Optional[str]:
    return d.isoformat() if d else None
