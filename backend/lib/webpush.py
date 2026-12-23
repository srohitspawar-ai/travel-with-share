"""Alerts for the website, even when it is closed (Web Push).

No setup needed: the signing key is created once and kept in the database. The push carries no
content — the service worker shows a generic "new alert" — so nothing private leaves the server.
"""

import base64
import logging
import time
from urllib.parse import urlparse

import httpx
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from lib.db import db

logger = logging.getLogger(__name__)

# Browsers' own push services. Anything else is refused, so the server can't be pointed elsewhere.
PUSH_HOSTS = ("fcm.googleapis.com", "web.push.apple.com", ".push.services.mozilla.com", ".notify.windows.com")
CONTACT = "https://travel-with-share.vercel.app"


def allowed_endpoint(url: str) -> bool:
    u = urlparse(url)
    host = u.hostname or ""
    return u.scheme == "https" and any(host == h or (h.startswith(".") and host.endswith(h)) for h in PUSH_HOSTS)


async def keys() -> tuple[str, str]:
    """(private key PEM, public key as the browser wants it)."""
    doc = await db.settings.find_one({"_id": "vapid"})
    if not doc:
        key = ec.generate_private_key(ec.SECP256R1())
        pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
        point = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        public = base64.urlsafe_b64encode(point).decode().rstrip("=")
        await db.settings.update_one({"_id": "vapid"}, {"$setOnInsert": {"private": pem, "public": public}}, upsert=True)
        doc = await db.settings.find_one({"_id": "vapid"})
    return doc["private"], doc["public"]


async def send_web_push(recipients: list[str]) -> None:
    subs = await db.web_push.find({"user_id": {"$in": recipients}}, {"_id": 0, "endpoint": 1}).to_list(50)
    if not subs:
        return
    private, public = await keys()
    async with httpx.AsyncClient(timeout=10) as client:
        for s in subs:
            url = s["endpoint"]
            u = urlparse(url)
            token = jwt.encode({"aud": f"{u.scheme}://{u.netloc}", "exp": int(time.time()) + 12 * 3600, "sub": CONTACT}, private, algorithm="ES256")
            res = await client.post(url, headers={"Authorization": f"vapid t={token}, k={public}", "TTL": "86400", "Urgency": "high"})
            if res.status_code in (404, 410):  # the browser dropped this subscription
                await db.web_push.delete_one({"endpoint": url})
            elif res.status_code >= 400:
                logger.warning("Web push refused: %s", res.status_code)
