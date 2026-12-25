"""First departments, and an employee record for everyone who is already on the team."""

import uuid

from models.rides import utcnow

DEPARTMENTS = {"Support": "support", "Documents": "checker", "Rides and trucks": "operations", "HR": "hr"}


async def up(db) -> None:
    from company.people import ON_TEAM, ensure_employee, owner_id  # local: company imports the app

    of_role = {}
    for name, role in DEPARTMENTS.items():
        await db.departments.update_one({"name": name}, {"$setOnInsert": {"id": str(uuid.uuid4()), "name": name, "head_id": None, "created_at": utcnow()}}, upsert=True)
        of_role[role] = (await db.departments.find_one({"name": name}))["id"]
    boss = await owner_id()
    async for u in db.users.find(ON_TEAM, {"_id": 0, "user_id": 1, "admin_role": 1}):
        uid = u["user_id"]
        await ensure_employee(uid, manager_id=None if uid == boss else boss, department_id=of_role.get(u.get("admin_role")))
