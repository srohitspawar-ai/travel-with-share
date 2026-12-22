"""One account per person across the website (Clerk) and the phone app (Emergent Google).

`users` = {user_id, email, name, picture, clerk_id?}. user_id is the id every ride,
connection, rating and alert is keyed by. Existing website accounts keep their Clerk id as
user_id; a phone sign-in with the same email lands on that same user_id.
"""

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

from clerk_auth import clerk_primary_email, clerk_user_id_by_email
from lib.db import db


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def user_for_clerk(clerk_id: str) -> str:
    """Canonical user_id for a website (Clerk) user; links by email on first sight."""
    doc = await db.users.find_one({"clerk_id": clerk_id}, {"_id": 0, "user_id": 1})
    if doc:
        return doc["user_id"]
    if await db.users.find_one({"user_id": clerk_id, "deleted_at": {"$ne": None}}, {"_id": 1}):
        raise HTTPException(status_code=401, detail="This account was deleted")
    email = await run_in_threadpool(clerk_primary_email, clerk_id)
    if email:
        existing = await db.users.find_one({"email": email}, {"_id": 0})
        if existing:  # signed in on the phone first -> attach the website login to that account
            await db.users.update_one({"user_id": existing["user_id"]}, {"$set": {"clerk_id": clerk_id}})
            return existing["user_id"]
    try:
        await db.users.insert_one({"user_id": clerk_id, "clerk_id": clerk_id, "email": email, "created_at": _now()})
    except DuplicateKeyError:  # a parallel request created it
        doc = await db.users.find_one({"clerk_id": clerk_id}, {"_id": 0, "user_id": 1})
        if doc:
            return doc["user_id"]
    return clerk_id


async def upsert_google_user(email: str, name: str, picture: str | None) -> dict:
    """Phone-app Google sign-in: reuse the account with this email (or its website Clerk
    account), never create duplicates."""
    email = email.lower()
    doc = await db.users.find_one({"email": email}, {"_id": 0})
    if not doc:
        clerk_id = await run_in_threadpool(clerk_user_id_by_email, email)
        if clerk_id:
            doc = await db.users.find_one({"clerk_id": clerk_id}, {"_id": 0})
            if doc:
                await db.users.update_one({"user_id": doc["user_id"]}, {"$set": {"email": email}})
        if not doc:
            doc = {"user_id": clerk_id or f"user_{uuid.uuid4().hex[:12]}", "email": email, "created_at": _now()}
            if clerk_id:
                doc["clerk_id"] = clerk_id
            try:
                await db.users.insert_one(dict(doc))
            except DuplicateKeyError:
                doc = await db.users.find_one({"email": email}, {"_id": 0}) or doc
    await db.users.update_one({"user_id": doc["user_id"]}, {"$set": {"name": name, "picture": picture}})
    return {"user_id": doc["user_id"], "email": email, "name": name, "picture": picture}


async def user_for_session_token(token: str) -> str:
    """Validate a phone-app session token minted by POST /api/auth/session."""
    s = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not s:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    expires_at = s["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < _now():
        raise HTTPException(status_code=401, detail="Session expired")
    return s["user_id"]
