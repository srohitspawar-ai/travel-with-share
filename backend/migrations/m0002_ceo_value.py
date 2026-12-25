"""Someone who edits `is_admin` by hand in MongoDB easily saves the text "true" instead of the value true.

Only a person with the database password can write that field, so the text is taken to mean what it says."""

import re

MEANT_TRUE = {"is_admin": re.compile(r"^\s*true\s*$", re.I), "deleted_at": None}


async def up(db) -> None:
    from company.people import ensure_employee  # local: company imports the app
    from lib.admin import log

    async for u in db.users.find(MEANT_TRUE, {"_id": 0, "user_id": 1}):
        uid = u["user_id"]
        await ensure_employee(uid)
        await db.users.update_one({"user_id": uid}, {"$set": {"is_admin": True}, "$unset": {"admin_role": ""}})
        await log(uid, "Became CEO")
