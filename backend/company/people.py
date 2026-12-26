"""Employee records. Login and role live in `users`; everything about the job lives in `employees`."""

from datetime import date
from typing import Optional

from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from company.access import ON_TEAM, OWNER, all_roles, role_of
from lib.admin import name_of
from lib.db import db
from models.rides import utcnow


async def _next_code() -> str:
    row = await db.counters.find_one_and_update({"_id": "employee"}, {"$inc": {"n": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return f"TWS-{row['n']:03d}"


async def ensure_employee(user_id: str, *, manager_id: Optional[str] = None, department_id: Optional[str] = None) -> dict:
    """The person's record, made now if they have none. Someone who left and came back keeps their old number."""
    found = await db.employees.find_one({"user_id": user_id}, {"_id": 0})
    if found and found["status"] == "active":
        return found
    if found:
        await db.employees.update_one({"user_id": user_id}, {"$set": {"status": "active", "manager_id": manager_id}, "$unset": {"left_at": ""}})
    else:
        try:
            await db.employees.insert_one({
                "user_id": user_id, "code": await _next_code(), "title": "", "department_id": department_id, "team_id": None, "manager_id": manager_id,
                "joined_on": date.today().isoformat(), "status": "active", "created_at": utcnow(),
            })
        except DuplicateKeyError:  # two requests at the same moment
            pass
    return await db.employees.find_one({"user_id": user_id}, {"_id": 0})


async def owner_id() -> Optional[str]:
    d = await db.users.find_one({"is_admin": True, "deleted_at": None}, {"_id": 0, "user_id": 1}, sort=[("created_at", 1)])
    return d["user_id"] if d else None


async def person_leaves(user_id: str) -> None:
    """Keeps the record for history; the people under them move up to their manager."""
    from company import approvals, projects  # local: they import this file

    await approvals.person_left(user_id)
    await projects.person_left(user_id)
    e = await db.employees.find_one({"user_id": user_id}, {"_id": 0, "manager_id": 1}) or {}
    await db.employees.update_many({"manager_id": user_id}, {"$set": {"manager_id": e.get("manager_id") or await owner_id()}})
    await db.departments.update_many({"head_id": user_id}, {"$set": {"head_id": None}})
    await db.teams.update_many({"lead_id": user_id}, {"$set": {"lead_id": None}})
    await db.employees.update_one({"user_id": user_id}, {"$set": {"status": "left", "left_at": utcnow(), "team_id": None, "extra_departments": []}})
    await db.access_overrides.delete_many({"user_id": user_id})  # special access never waits for them to come back


async def work_name(user_id: str) -> str:
    d = await db.users.find_one({"user_id": user_id}, {"_id": 0, "staff_name": 1}) or {}
    return d.get("staff_name") or await name_of(user_id)


async def check_active(user_id: Optional[str], what: str) -> None:
    if user_id and not await role_of(user_id):
        raise HTTPException(status_code=422, detail=f"The {what} must be someone who works here now")


async def check_no_loop(user_id: str, manager_id: Optional[str]) -> None:
    """A person cannot report to themselves, or to someone who reports to them."""
    seen, up = {user_id}, manager_id
    while up:
        if up in seen:
            raise HTTPException(status_code=422, detail="This manager already reports to this person. Choose someone else.")
        seen.add(up)
        up = (await db.employees.find_one({"user_id": up}, {"_id": 0, "manager_id": 1}) or {}).get("manager_id")


async def everyone(only: Optional[set[str]] = None) -> list[dict]:
    """Login, role and job of each person who works here, joined together. `only` keeps the people somebody may see."""
    fields = {"_id": 0, "user_id": 1, "email": 1, "staff_name": 1, "is_admin": 1, "admin_role": 1, "work_paused_at": 1, "last_seen_at": 1}
    users = await db.users.find(ON_TEAM, fields).to_list(1000)
    roles = await all_roles()
    jobs = {e["user_id"]: e async for e in db.employees.find({"user_id": {"$in": [u["user_id"] for u in users]}}, {"_id": 0})}
    names = {u["user_id"]: u.get("staff_name") or await name_of(u["user_id"]) for u in users}
    rows = []
    for u in users:
        uid = u["user_id"]
        if only is not None and uid not in only:
            continue
        role = OWNER if u.get("is_admin") is True else u["admin_role"]
        r = {"name": "CEO", "level": 0} if role == OWNER else roles.get(role, {"name": role, "level": 9})
        job = jobs.get(uid) or await ensure_employee(uid)
        boss = job.get("manager_id")
        rows.append({
            "user_id": uid, "name": names[uid], "email": u.get("email"), "role": role, "role_name": r["name"], "level": r["level"], "code": job["code"],
            "title": job.get("title") or None, "department_id": job.get("department_id"), "team_id": job.get("team_id"), "joined_on": job.get("joined_on"),
            "extra_departments": job.get("extra_departments") or [], "paused": bool(u.get("work_paused_at")) and role != OWNER, "last_seen_at": u.get("last_seen_at"),
            "manager": {"user_id": boss, "name": names[boss]} if boss in names else None,
        })
    return sorted(rows, key=lambda x: (x["level"], x["name"].lower()))
