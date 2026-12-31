"""Emergent-managed Clerk auth, inert until CLERK_PUBLISHABLE_KEY/CLERK_SECRET_KEY
are set: /api/clerk/config for the frontend or app, the /api/__clerk production relay
(zero DNS per app), and the require_user dependency for protected routes."""

import logging
import os
from functools import lru_cache

import jwt
import requests
from fastapi import APIRouter, HTTPException, Request, Response
from requests.adapters import HTTPAdapter
from starlette.concurrency import run_in_threadpool
from urllib3.util.retry import Retry

logger = logging.getLogger(__name__)

CLERK_FRONTEND_API = "https://frontend-api.clerk.dev"
CLERK_BACKEND_API = "https://api.clerk.com/v1"
PROXY_PATH = "/__clerk"

# Per-hop headers are never relayed; requests decodes the body, so its encoding goes too.
_HOP_HEADERS = {
    "host", "connection", "keep-alive", "content-length", "transfer-encoding",
    "te", "trailer", "upgrade", "proxy-authorization", "proxy-authenticate",
    "content-encoding",
}

clerk_router = APIRouter(prefix="/api")
_http = requests.Session()
# Clerk's edge closes idle keep-alive connections; retry idempotent calls on a dropped one.
_retry = Retry(total=2, connect=2, read=2, status=0, backoff_factor=0.1,
               allowed_methods=frozenset({"GET", "HEAD", "OPTIONS"}))
_http.mount("https://", HTTPAdapter(pool_maxsize=40, max_retries=_retry))  # matches the threadpool size


def _publishable_key() -> str:
    return os.environ.get("CLERK_PUBLISHABLE_KEY", "")


def _secret_key() -> str:
    return os.environ.get("CLERK_SECRET_KEY", "")


def _is_production() -> bool:
    # Only production instances are served through the /api/__clerk proxy.
    return _publishable_key().startswith("pk_live_")


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""


@clerk_router.get("/clerk/config")
def clerk_config():
    """What the frontend or app needs to start Clerk (the publishable key is public)."""
    key = _publishable_key()
    return {
        "enabled": bool(key and _secret_key()),
        "publishable_key": key,
        "proxy_url": PROXY_PATH if _is_production() else "",
    }


@clerk_router.api_route("/__clerk/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def clerk_proxy(path: str, request: Request):
    """Relay Clerk's Frontend API through this app's own domain."""
    if not _is_production():
        raise HTTPException(status_code=404)
    host = request.headers.get("x-forwarded-host") or request.headers.get("host", "")
    headers = {k: v for k, v in request.headers.items() if k.lower() not in _HOP_HEADERS}
    headers["Clerk-Proxy-Url"] = f"https://{host.split(',')[0].strip()}{PROXY_PATH}"
    headers["Clerk-Secret-Key"] = _secret_key()
    headers["X-Forwarded-For"] = _client_ip(request)
    headers["Accept-Encoding"] = "gzip"  # requests cannot decode brotli

    body = await request.body()
    req_kwargs = dict(
        params=list(request.query_params.multi_items()),
        headers=headers,
        data=body,
        allow_redirects=False,
        timeout=30,
    )
    try:
        upstream = await run_in_threadpool(_http.request, request.method, f"{CLERK_FRONTEND_API}/{path}", **req_kwargs)
    except requests.exceptions.ConnectionError:
        # Retry once on a fresh socket when Clerk's edge drops an idle keep-alive connection on POST/PATCH.
        try:
            upstream = await run_in_threadpool(requests.request, request.method, f"{CLERK_FRONTEND_API}/{path}", **req_kwargs)
        except requests.RequestException as exc:
            logger.error("LOGIN service did not answer: %s", type(exc).__name__)
            return Response(status_code=502)
    except requests.RequestException as exc:
        logger.error("LOGIN service did not answer: %s", type(exc).__name__)
        # Clerk's frontend retries a 502; an unhandled error would be a bare 500.
        return Response(status_code=502)
    response = Response(content=upstream.content, status_code=upstream.status_code)
    raw = upstream.raw.headers
    for name in {n.lower() for n in raw.keys()} - _HOP_HEADERS:
        # getlist keeps every Set-Cookie separate; joining them breaks sessions.
        for value in raw.getlist(name):
            response.raw_headers.append((name.encode(), value.encode()))
    return response


@lru_cache(maxsize=1)
def _jwks_client(secret_key: str) -> jwt.PyJWKClient:
    # Caches Clerk's signing keys and refetches when it meets a new key id.
    return jwt.PyJWKClient(
        f"{CLERK_BACKEND_API}/jwks",
        # Clerk's edge rejects urllib's default User-Agent (Cloudflare 1010).
        headers={"Authorization": f"Bearer {secret_key}", "User-Agent": "emergent-clerk-auth"},
        lifespan=3600,
        timeout=10,
    )


def verify_session_token(token: str) -> dict:
    """Return the verified claims of a Clerk session token, or raise 401.
    Never hardcode `iss`: preview uses Clerk's dev host, while production uses `https://<domain>/api/__clerk`."""
    try:
        key = _jwks_client(_secret_key()).get_signing_key_from_jwt(token).key
        return jwt.decode(token, key=key, algorithms=["RS256"], leeway=5)
    except jwt.PyJWKClientConnectionError as exc:
        # Not the person's fault: Clerk is down or refuses CLERK_SECRET_KEY.
        logger.error("LOGIN keys could not be read: %s", exc)
        raise HTTPException(status_code=503, detail="Login is not working right now. Try again in a minute")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired session")


def clerk_primary_email(user_id: str) -> str | None:
    """Primary email of a Clerk user (Clerk Backend API), used to link the phone app's
    Google sign-in to the same account. None when unavailable."""
    try:
        r = _http.get(f"{CLERK_BACKEND_API}/users/{user_id}", headers={"Authorization": f"Bearer {_secret_key()}"}, timeout=10)
        if r.status_code != 200:
            logger.warning("LOGIN service refused a user lookup: %s", r.status_code)
            return None
        u = r.json()
        primary = u.get("primary_email_address_id")
        for e in u.get("email_addresses") or []:
            if e.get("id") == primary:
                return (e.get("email_address") or "").lower() or None
    except requests.RequestException as exc:
        logger.warning("LOGIN service did not answer a user lookup: %s", type(exc).__name__)
        return None
    return None


def clerk_email_is_verified(user_id: str, email: str) -> bool:
    """True only when this website account has proved that the address is theirs."""
    try:
        r = _http.get(f"{CLERK_BACKEND_API}/users/{user_id}", headers={"Authorization": f"Bearer {_secret_key()}"}, timeout=10)
        found = r.json().get("email_addresses") or [] if r.status_code == 200 else []
    except requests.RequestException:
        return False
    return any((e.get("email_address") or "").lower() == email and (e.get("verification") or {}).get("status") == "verified" for e in found)


def clerk_user_id_by_email(email: str) -> str | None:
    """Clerk user id registered with this email on the website, if any."""
    if not _secret_key():
        return None
    try:
        r = _http.get(f"{CLERK_BACKEND_API}/users", params={"email_address": email}, headers={"Authorization": f"Bearer {_secret_key()}"}, timeout=10)
        if r.status_code == 200 and isinstance(r.json(), list) and r.json():
            return r.json()[0].get("id")
    except requests.RequestException:
        return None
    return None


def clerk_delete_user(user_id: str) -> bool:
    """Delete the website (Clerk) login itself — part of account deletion."""
    if not _secret_key():
        return False
    try:
        r = _http.delete(f"{CLERK_BACKEND_API}/users/{user_id}", headers={"Authorization": f"Bearer {_secret_key()}"}, timeout=10)
        return r.status_code in (200, 404)
    except requests.RequestException:
        return False


async def require_user(request: Request) -> dict:
    """FastAPI dependency: the signed-in user. Two transports share one account space:
    - website: Clerk session JWT (`Authorization: Bearer` or Clerk's `__session` cookie);
    - phone app: Emergent Google `session_token` (opaque Bearer, looked up in user_sessions).
    user["user_id"] is the canonical id (lib/identity), the same for both when emails match."""
    from lib.admin import refuse_if_stopped  # local: avoids import cycle
    from lib.identity import user_for_clerk, user_for_session_token

    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else request.cookies.get("__session", "")
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    if token.count(".") != 2:  # not a JWT -> phone app session token
        uid = await user_for_session_token(token)
        await refuse_if_stopped(request, uid)
        return {"user_id": uid, "session_id": None, "claims": {}}
    if not _secret_key():
        raise HTTPException(status_code=503, detail="Clerk is not configured")
    claims = await run_in_threadpool(verify_session_token, token)
    uid = await user_for_clerk(claims["sub"])
    await refuse_if_stopped(request, uid)
    return {"user_id": uid, "session_id": claims.get("sid"), "claims": claims}
