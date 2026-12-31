"""Phone push notifications.

- Expo push service (default, free, no key): the app registers its ExponentPushToken, stored in
  `push_tokens`; alerts are sent to https://exp.host. Android delivery needs FCM credentials
  uploaded to YOUR Expo project (expo.dev > project > Credentials). Optional EXPO_ACCESS_TOKEN
  if you enable "enhanced push security" in Expo.
- Emergent relay (only when EMERGENT_PUSH_KEY is set, i.e. hosted on Emergent).
"""

import asyncio
import logging
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException

from clerk_auth import require_user
from lib.db import db
from lib.webpush import send_web_push
from models.auth import PushRegistration
from models.rides import utcnow

logger = logging.getLogger(__name__)

PUSH_BASE_URL = "https://integrations.emergentagent.com"
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

router = APIRouter(tags=["push"])
_client: httpx.AsyncClient | None = None


def _relay() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(base_url=PUSH_BASE_URL, timeout=10.0)
    return _client


def relay_enabled() -> bool:
    key = os.environ.get("EMERGENT_PUSH_KEY", "").strip()
    return bool(key) and key != "placeholder"


def _headers() -> dict:
    # Read at call time: the deploy replaces the placeholder with the real key.
    return {"X-Push-Key": os.environ.get("EMERGENT_PUSH_KEY", "placeholder")}


@router.post("/register-push", status_code=201)
async def register_push(body: PushRegistration, user: dict = Depends(require_user)):
    # user_id comes from the signed-in session, never from the request body.
    if not body.expo_token and not body.device_token:
        raise HTTPException(422, "expo_token or device_token is required")
    if body.expo_token:
        if not body.expo_token.startswith(("ExponentPushToken[", "ExpoPushToken[")):
            raise HTTPException(422, "Not an Expo push token")
        await db.push_tokens.update_one(
            {"token": body.expo_token},
            {"$set": {"token": body.expo_token, "user_id": user["user_id"], "platform": body.platform, "disabled": False, "updated_at": utcnow()}},
            upsert=True,
        )
    if body.device_token and relay_enabled():
        payload = {"user_id": user["user_id"], "platform": body.platform, "device_token": body.device_token}
        resp = await _relay().post("/api/v1/push/users/register", json=payload, headers=_headers())
        if resp.status_code >= 400:
            logger.warning("Emergent push relay registration failed: %s", resp.status_code)
    return {"status": "registered"}


@router.post("/unregister-push", status_code=204)
async def unregister_push(body: PushRegistration, user: dict = Depends(require_user)):
    """Signing out in the phone app: this phone must not get that person's alerts any more."""
    if body.expo_token:
        await db.push_tokens.update_one({"token": body.expo_token, "user_id": user["user_id"]}, {"$set": {"disabled": True, "updated_at": utcnow()}})


async def _send_expo(recipients: list[str], data: dict) -> None:
    tokens = [t["token"] async for t in db.push_tokens.find({"user_id": {"$in": recipients}, "disabled": {"$ne": True}}, {"_id": 0, "token": 1})]
    if not tokens:
        return
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if os.environ.get("EXPO_ACCESS_TOKEN"):
        headers["Authorization"] = f"Bearer {os.environ['EXPO_ACCESS_TOKEN']}"
    for i in range(0, len(tokens), 100):
        chunk = tokens[i : i + 100]
        messages = [{"to": t, "title": data["title"], "body": data["message"], "sound": "default", "channelId": "default",
                     "data": {"deeplink": data.get("action_url")}} for t in chunk]
        async with httpx.AsyncClient(timeout=15) as c:
            resp = await c.post(EXPO_PUSH_URL, json=messages, headers=headers)
        if resp.status_code >= 400:
            logger.warning("Expo push failed: %s %s", resp.status_code, resp.text[:200])
            continue
        for token, ticket in zip(chunk, resp.json().get("data", [])):
            if ticket.get("status") != "error":
                continue
            reason = (ticket.get("details") or {}).get("error")
            if reason != "DeviceNotRegistered":  # for example InvalidCredentials: Firebase is not set up
                logger.warning("PHONE ALERT refused by Expo: %s", reason or "no reason given")
            else:
                await db.push_tokens.update_one({"token": token}, {"$set": {"disabled": True, "updated_at": utcnow()}})


async def send_push(recipients: list[str], data: dict, idempotency_key: str | None = None, _attempt: int = 0) -> None:
    """data: title and message required; subtext, image_url, action_url optional."""
    if not recipients:
        return
    if len(recipients) > 100:
        raise ValueError("max 100 recipients per call; chunk before sending")
    if "title" not in data or "message" not in data:
        raise ValueError("data must include title and message")
    try:
        await send_web_push(recipients)
    except Exception as exc:  # website alerts never stop the app's push
        logger.warning("Web push failed: %s", type(exc).__name__)
    await _send_expo(recipients, data)
    if not relay_enabled():
        return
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
