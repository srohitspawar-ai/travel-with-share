"""How the first CEO account is made. No password or email is written in the code.

Either run `python manage.py make-ceo --email you@example.com`, or set CEO_EMAIL on the server: the first time that
person opens the portal they become CEO, but only while the company has no CEO at all."""

import os

from starlette.concurrency import run_in_threadpool

from clerk_auth import clerk_email_is_verified
from company.people import ensure_employee
from lib.admin import log
from lib.db import db


async def make_ceo(email: str) -> str:
    """Returns the user id. The person must have signed in to the app once, so that the account exists."""
    email = email.strip().lower()
    account = await db.users.find_one({"email": email, "deleted_at": None}, {"_id": 0, "user_id": 1})
    if not account:
        raise LookupError(f"No account uses {email}. Sign in to the app once with this email, then run this again.")
    uid = account["user_id"]
    await db.users.update_one({"user_id": uid}, {"$set": {"is_admin": True}, "$unset": {"admin_role": ""}})
    await ensure_employee(uid)
    await log(uid, "Became CEO")
    return uid


async def claim_ceo(user_id: str) -> bool:
    wanted = os.environ.get("CEO_EMAIL", "").strip().lower()
    if not wanted or await db.users.find_one({"is_admin": True, "deleted_at": None}, {"_id": 1}):
        return False
    account = await db.users.find_one({"user_id": user_id, "deleted_at": None}, {"_id": 0, "email": 1, "clerk_id": 1}) or {}
    if (account.get("email") or "").lower() != wanted:
        return False
    # An address typed at sign-up but never confirmed proves nothing.
    if not account.get("clerk_id") or not await run_in_threadpool(clerk_email_is_verified, account["clerk_id"], wanted):
        return False
    await make_ceo(wanted)
    return True
