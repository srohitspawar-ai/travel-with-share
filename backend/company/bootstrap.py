"""How the first CEO account is made. No password or email is written in the code.

Either run `python manage.py make-ceo --email you@example.com`, or set CEO_EMAIL on the server: the first time that
person opens the portal they become CEO, but only while the company has no CEO at all."""

import hashlib
import os

from starlette.concurrency import run_in_threadpool

from clerk_auth import clerk_email_is_verified
from company.people import ensure_employee
from lib.admin import log
from lib.db import db

# TEMPORARY, remove once the first CEO is in: the founder's email as a SHA-256 hash, because this repository is public.
FOUNDER = "63d60ef44564e5f63f471688b1c1a5ab6942386481a02b4630f005a4971af459"


async def make_ceo(email: str) -> str:
    """Returns the user id. The person must have signed in to the app once, so that the account exists."""
    email = email.strip().lower()
    account = await db.users.find_one({"email": email, "deleted_at": None}, {"_id": 0, "user_id": 1})
    if not account:
        raise LookupError(f"No account uses {email}. Sign in to the app once with this email, then run this again.")
    await _promote(account["user_id"])
    return account["user_id"]


async def _promote(user_id: str) -> None:
    await db.users.update_one({"user_id": user_id}, {"$set": {"is_admin": True}, "$unset": {"admin_role": ""}})
    await ensure_employee(user_id)
    await log(user_id, "Became CEO")


async def claim_ceo(user_id: str) -> bool:
    account = await db.users.find_one({"user_id": user_id, "deleted_at": None}, {"_id": 0, "email": 1, "clerk_id": 1, "is_admin": 1}) or {}
    email = (account.get("email") or "").strip().lower()
    if not email:
        return False
    # Only someone with the database password can write is_admin, and by hand it is easily saved as the text "true".
    if str(account.get("is_admin")).strip().lower() == "true":
        await _promote(user_id)
        return True
    wanted = os.environ.get("CEO_EMAIL", "").strip().lower()
    if email != wanted and hashlib.sha256(email.encode()).hexdigest() != FOUNDER:
        return False
    if await db.users.find_one({"is_admin": True, "deleted_at": None}, {"_id": 1}):
        return False
    # An address typed at sign-up but never confirmed proves nothing.
    if not account.get("clerk_id") or not await run_in_threadpool(clerk_email_is_verified, account["clerk_id"], email):
        return False
    await _promote(user_id)
    return True
