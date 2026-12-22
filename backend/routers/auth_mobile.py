"""Phone app sign-in: Emergent-managed Google. The website keeps Clerk; both resolve to the
same account by email (lib/identity)."""

import secrets
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request

from clerk_auth import require_user
from lib.db import db
from lib.identity import upsert_google_user
from models.auth import AuthUser, SessionExchange, SessionResult

router = APIRouter(prefix="/auth", tags=["auth"])

SESSION_DATA_URL = "https://api.emergent.sh/auth/v1/env/oauth/session-data"


@router.post("/session", response_model=SessionResult)
async def exchange_session(body: SessionExchange):
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(SESSION_DATA_URL, headers={"X-Session-ID": body.session_id})
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Sign-in service unavailable, try again")
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Sign-in expired, please try again")
    data = r.json()
    email = (data.get("email") or "").strip()
    if not email:
        raise HTTPException(status_code=401, detail="Google account has no email")
    user = await upsert_google_user(email, data.get("name") or email.split("@")[0], data.get("picture"))
    token = secrets.token_urlsafe(32)  # our own opaque token, never a JWT (require_user tells them apart)
    now = datetime.now(timezone.utc)
    await db.user_sessions.insert_one(
        {"session_token": token, "user_id": user["user_id"], "expires_at": now + timedelta(days=7), "created_at": now}
    )
    return SessionResult(session_token=token, user=AuthUser(**user))


@router.get("/me", response_model=AuthUser)
async def me(user: dict = Depends(require_user)):
    doc = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0}) or {}
    return AuthUser(user_id=user["user_id"], email=doc.get("email"), name=doc.get("name"), picture=doc.get("picture"))


@router.post("/logout")
async def logout(request: Request):
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if token:
        # expire (not delete) this one session; the TTL index removes it later
        await db.user_sessions.update_one({"session_token": token}, {"$set": {"expires_at": datetime.now(timezone.utc)}})
    return {"ok": True}
