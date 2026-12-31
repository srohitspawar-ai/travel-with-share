"""Phone app sign-in. Two interchangeable ways, both ending in our own opaque session token:
- POST /auth/google  — your own Google OAuth client: the app sends Google's ID token, verified here
  against Google's public keys and GOOGLE_OAUTH_CLIENT_IDS (no third-party service involved).
- POST /auth/session — Emergent-managed Google sign-in (only when running on Emergent).
The website keeps Clerk; all resolve to the same account by email (lib/identity)."""

import asyncio
import os
import secrets
from datetime import datetime, timedelta, timezone

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request

from clerk_auth import require_user
from lib.db import db
from lib.identity import upsert_google_user
from models.auth import AuthUser, GoogleIdTokenSignIn, SessionExchange, SessionResult

router = APIRouter(prefix="/auth", tags=["auth"])

SESSION_DATA_URL = "https://api.emergent.sh/auth/v1/env/oauth/session-data"
GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")
_google_jwks = jwt.PyJWKClient(GOOGLE_CERTS_URL, cache_keys=True, lifespan=3600)


async def _new_session(email: str, name: str | None, picture: str | None) -> SessionResult:
    user = await upsert_google_user(email, name or email.split("@")[0], picture)
    token = secrets.token_urlsafe(32)  # our own opaque token, never a JWT (require_user tells them apart)
    now = datetime.now(timezone.utc)
    await db.user_sessions.insert_one(
        {"session_token": token, "user_id": user["user_id"], "expires_at": now + timedelta(days=7), "created_at": now}
    )
    return SessionResult(session_token=token, user=AuthUser(**user))


def _google_client_ids() -> list[str]:
    return [c.strip() for c in os.environ.get("GOOGLE_OAUTH_CLIENT_IDS", "").split(",") if c.strip()]


def verify_google_id_token(id_token: str) -> dict:
    """Signature (Google's JWKS), audience (your client IDs), issuer, expiry, verified email."""
    audiences = _google_client_ids()
    if not audiences:
        raise HTTPException(status_code=503, detail="Google sign-in is not configured on this server (GOOGLE_OAUTH_CLIENT_IDS)")
    try:
        key = _google_jwks.get_signing_key_from_jwt(id_token).key
        claims = jwt.decode(id_token, key, algorithms=["RS256"], audience=audiences, leeway=30)
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(status_code=503, detail="Google sign-in is not working right now. Try again in a minute") from exc
    except (jwt.PyJWTError, jwt.PyJWKClientError) as exc:
        raise HTTPException(status_code=401, detail="Google sign-in could not be verified") from exc
    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise HTTPException(status_code=401, detail="Google sign-in could not be verified")
    if not claims.get("email") or claims.get("email_verified") not in (True, "true"):
        raise HTTPException(status_code=401, detail="Google account email is not verified")
    return claims


@router.post("/google", response_model=SessionResult)
async def google_sign_in(body: GoogleIdTokenSignIn):
    claims = await asyncio.to_thread(verify_google_id_token, body.id_token)  # JWKS fetch is blocking
    return await _new_session(claims["email"].strip(), claims.get("name"), claims.get("picture"))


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
    return await _new_session(email, data.get("name"), data.get("picture"))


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
