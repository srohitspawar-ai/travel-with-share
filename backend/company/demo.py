"""A sample company for development. Every row is marked `demo: true`, and a real database is refused."""

import os

from company.people import ensure_employee
from lib.db import db
from models.rides import utcnow

PEOPLE = [  # id, name, role, title, department, manager
    ("demo-ceo", "Demo Ceo", "owner", "Chief executive", None, None),
    ("demo-cofounder", "Demo Cofounder", "cofounder", "Co-founder", None, "demo-ceo"),
    ("demo-admin", "Demo Admin", "admin", "Office admin", None, "demo-ceo"),
    ("demo-hr", "Demo Hr", "hr", "HR manager", "HR", "demo-admin"),
    ("demo-support-1", "Demo Support One", "support", "Support lead", "Support", "demo-admin"),
    ("demo-support-2", "Demo Support Two", "support", "Support", "Support", "demo-support-1"),
    ("demo-checker", "Demo Checker", "checker", "Document checker", "Documents", "demo-admin"),
    ("demo-operations", "Demo Operations", "operations", "Operations", "Rides and trucks", "demo-admin"),
    ("demo-employee", "Demo Employee", "employee", "Office helper", "HR", "demo-hr"),
]


async def _refuse_real_database() -> None:
    name = db.name.lower()
    if os.environ.get("APP_ENV") != "development" or not any(w in name for w in ("dev", "test", "demo")):
        raise PermissionError("Sample data is only for development. Set APP_ENV=development and use a database with dev, test or demo in its name.")
    if await db.users.find_one({"is_admin": True, "demo": {"$ne": True}, "deleted_at": None}, {"_id": 1}):
        raise PermissionError("This database has a real CEO account. Sample data was not added.")


async def seed_demo() -> str:
    await _refuse_real_database()
    departments = {d["name"]: d["id"] async for d in db.departments.find({}, {"_id": 0, "name": 1, "id": 1})}
    for uid, name, role, title, department, manager in PEOPLE:
        login = {"is_admin": True} if role == "owner" else {"admin_role": role}
        await db.users.update_one({"user_id": uid}, {"$set": {"email": f"{uid}@example.com", "staff_name": name, "demo": True, "created_at": utcnow(), **login}}, upsert=True)
        await ensure_employee(uid, manager_id=manager)
        await db.employees.update_one({"user_id": uid}, {"$set": {"title": title, "department_id": departments.get(department), "manager_id": manager, "demo": True}})
    return f"Added {len(PEOPLE)} sample people"


async def clear_demo() -> str:
    await _refuse_real_database()
    ids = [p[0] for p in PEOPLE]
    for collection in (db.employees, db.users):
        await collection.delete_many({"user_id": {"$in": ids}, "demo": True})
    return "Sample people removed"
