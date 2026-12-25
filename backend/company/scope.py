"""Whose records a person may open: only their own, their team, their department, or everyone."""

from lib.db import db


async def _below(user_id: str) -> set[str]:
    """Everyone who reports to them, directly or through others, and the teams they lead."""
    found, edge = set(), [user_id]
    while edge:
        rows = await db.employees.distinct("user_id", {"manager_id": {"$in": edge}, "status": "active"})
        edge = [r for r in rows if r not in found and r != user_id]
        found.update(edge)
    teams = await db.teams.distinct("id", {"lead_id": user_id})
    return found | set(await db.employees.distinct("user_id", {"team_id": {"$in": teams}, "status": "active"}))


async def visible_ids(user: dict) -> set[str] | None:
    """None means everyone."""
    uid = user["user_id"]
    if user["scope"] == "company":
        return None
    seen = {uid}
    if user["scope"] in ("team", "department"):
        seen |= await _below(uid)
    me = await db.employees.find_one({"user_id": uid}, {"_id": 0, "department_id": 1, "extra_departments": 1}) or {}
    # Departments the CEO opened for this one person count whatever their role is.
    places = set(me.get("extra_departments") or [])
    if user["scope"] == "department":
        places |= {me.get("department_id")} | set(await db.departments.distinct("id", {"head_id": uid}))
    places.discard(None)
    if places:
        seen |= set(await db.employees.distinct("user_id", {"department_id": {"$in": list(places)}, "status": "active"}))
    return seen
