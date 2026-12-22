"""Phone push notifications through Emergent's managed relay (no device tokens stored here)."""

import asyncio
import logging
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException

from clerk_auth import require_user
from models.auth import PushRegistration

logger = logging.getLogger(__name__)

PUSH_BASE_URL = "https://integrations.emergentagent.com"

router = APIRouter(tags=["push"])
_client: httpx.AsyncClient | None = None


def _relay() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(base_url=PUSH_BASE_URL, timeout=10.0)
    return _client


def _headers() -> dict:
    # Read at call time: the deploy replaces the placeholder with the real key.
    return {"X-Push-Key": os.environ.get("EMERGENT_PUSH_KEY", "placeholder")}


@router.post("/register-push", status_code=201)
async def register_push(body: PushRegistration, user: dict = Depends(require_user)):
    # user_id comes from the signed-in session, never from the request body.
    payload = {"user_id": user["user_id"], "platform": body.platform, "device_token": body.device_token}
    resp = await _relay().post("/api/v1/push/users/register", json=payload, headers=_headers())
    if resp.status_code == 401:
        raise HTTPException(500, "Push is not set up yet (publish and deploy the app)")
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()
    return {"status": "registered"}


async def send_push(recipients: list[str], data: dict, idempotency_key: str | None = None, _attempt: int = 0) -> None:
    """data: title and message required; subtext, image_url, action_url optional."""
    if not recipients:
        return
    if len(recipients) > 100:
        raise ValueError("max 100 recipients per call; chunk before sending")
    if "title" not in data or "message" not in data:
        raise ValueError("data must include title and message")
    payload: dict = {"recipients": recipients, "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    resp = await _relay().post("/api/v1/push/trigger", json=payload, headers=_headers())
    if resp.status_code == 401:
        raise HTTPException(500, "Push is not set up yet (publish and deploy the app)")
    is_json = resp.headers.get("content-type", "").startswith("application/json")
    code = resp.json().get("code", "") if is_json else ""
    if code == "idempotency_key_in_progress" and idempotency_key and _attempt < 3:
        await asyncio.sleep(3)
        return await send_push(recipients, data, idempotency_key, _attempt + 1)
    if code in ("insufficient_credits", "integration_disabled", "daily_limit_reached"):
        logger.warning("Push paused: %s (%s): %s", code, resp.status_code, resp.json().get("message", ""))
        return
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()
