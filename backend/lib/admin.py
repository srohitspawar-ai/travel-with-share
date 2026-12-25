"""Who is on the admin team, what each may do, and the record of what they did.

Owner (shown as "CEO"): users.is_admin = true, set by hand in the database, never from the app.
Everyone else: users.admin_role, given by an invite link and taken away in the portal. Checked on every request.
users.staff_lead marks the lead of a team, for show only."""

import re
import uuid
from typing import Optional

from fastapi import Depends, HTTPException, Request

from clerk_auth import require_user
from lib.db import db
from lib.notify import notify
from models.rides import utcnow

OWNER, ADMIN, SUPPORT, CHECKER, OPERATIONS, HR = "owner", "admin", "support", "checker", "operations", "hr"
STAFF = (ADMIN, SUPPORT, CHECKER, OPERATIONS, HR)


def _role(doc: Optional[dict]) -> Optional[str]:
    if not doc or doc.get("deleted_at"):
        return None
    if doc.get("is_admin") is True:
        return OWNER
    return doc.get("admin_role") if doc.get("admin_role") in STAFF else None


async def role_of(user_id: str) -> Optional[str]:
    return _role(await db.users.find_one({"user_id": user_id}, {"_id": 0, "is_admin": 1, "admin_role": 1, "deleted_at": 1}))


def only(*roles: str):
    """Route guard. The owner may do everything; everyone else must be named."""

    async def check(user: dict = Depends(require_user)) -> dict:
        role = await role_of(user["user_id"])
        if role != OWNER and role not in roles:
            raise HTTPException(status_code=403, detail="Only the admin team can do this")
        return {**user, "role": role}

    return check


async def tell_team(role: str, title: str, body: str, link: str) -> None:
    team = await db.users.find({"$or": [{"is_admin": True}, {"admin_role": {"$in": [ADMIN, role]}}], "deleted_at": None}, {"_id": 0, "user_id": 1}).to_list(30)
    for member in team:
        await notify(member["user_id"], "request", title, body[:120], link)


async def name_of(user_id: str) -> str:
    """Website accounts keep no name of their own here, so use the one they last travelled under."""
    ride = await db.rides.find_one({"owner_id": user_id}, {"_id": 0, "owner_name": 1}, sort=[("created_at", -1)])
    if ride:
        return ride["owner_name"]
    carrier = await db.goods_carriers.find_one({"user_id": user_id}, {"_id": 0, "name": 1})
    if carrier:
        return carrier["name"]
    sent = await db.parcels.find_one({"sender_id": user_id}, {"_id": 0, "sender_name": 1}, sort=[("created_at", -1)])
    if sent:
        return sent["sender_name"]
    return (await db.users.find_one({"user_id": user_id}, {"_id": 0, "name": 1}) or {}).get("name") or "No name yet"


async def staff_name(user_id: str) -> str:
    """The email says which team member it was even when names are the same."""
    doc = await db.users.find_one({"user_id": user_id}, {"_id": 0, "email": 1, "staff_name": 1}) or {}
    return " ".join(x for x in (doc.get("staff_name"), doc.get("email")) if x) or await name_of(user_id)


async def log(actor_id: str, action: str) -> None:
    """Kept for the owner."""
    await db.admin_log.insert_one({"id": str(uuid.uuid4()), "actor_id": actor_id, "actor": await staff_name(actor_id),
                                   "action": action[:400], "created_at": utcnow()})


# What a stopped person may still do: hand over parcels already on board, read alerts,
# write to support, delete the account.
_STILL_ALLOWED = re.compile(r"/api/(me/delete-account|support/messages|notifications/.+|goods/location|goods/parcels/[^/]+/(deliver|location))/?")


async def refuse_if_stopped(request: Request, user_id: str) -> None:
    if request.method in ("GET", "HEAD", "OPTIONS") or _STILL_ALLOWED.fullmatch(request.url.path):
        return
    doc = await db.users.find_one({"user_id": user_id, "stopped_at": {"$ne": None}}, {"_id": 0, "stop_reason": 1})
    if doc:
        raise HTTPException(status_code=403, detail=f"Your account is stopped by the support team. Reason: {doc.get('stop_reason') or 'not given'}")


async def stop_account(user_id: str, reason: str) -> None:
    """No new activity from now on, and everything still open ends with seats and space given back."""
    from models.rides import Ride  # local: these files import each other
    from routers.rides import _cancel_connections

    await db.users.update_one({"user_id": user_id}, {"$set": {"stopped_at": utcnow(), "stop_reason": reason}}, upsert=True)
    for d in await db.rides.find({"owner_id": user_id, "status": {"$in": ["active", "full"]}, "deleted_at": None}, {"_id": 0}).to_list(200):
        await _cancel_connections(Ride(**d), user_id)
        await db.rides.update_one({"id": d["id"]}, {"$set": {"status": "cancelled", "updated_at": utcnow()}})
    waiting = {"$or": [{"sender_id": user_id}, {"carrier_id": user_id}], "status": {"$in": ["requested", "accepted"]}}
    for p in await db.parcels.find(waiting, {"_id": 0, "id": 1}).to_list(300):
        before = await db.parcels.find_one_and_update({"id": p["id"], "status": {"$in": ["requested", "accepted"]}}, {"$set": {"status": "cancelled"}},
                                                      projection={"_id": 0, "photo": 0})
        if not before:
            continue
        if before["status"] == "accepted":
            await db.goods_trips.update_one({"id": before["trip_id"]}, {"$inc": {"free_kg": before["weight_kg"]}})
        other = before["carrier_id"] if before["sender_id"] == user_id else before["sender_id"]
        await notify(other, "cancelled", "A parcel request was cancelled", before["what"], f"/goods/parcels/{p['id']}")
    # A truck with parcels on board keeps its trip until they are delivered, but takes nothing new.
    loaded = await db.parcels.distinct("trip_id", {"carrier_id": user_id, "status": "picked"})
    await db.goods_trips.update_many({"carrier_id": user_id, "status": "open", "id": {"$in": loaded}}, {"$set": {"free_kg": 0}})
    await db.goods_trips.update_many({"carrier_id": user_id, "status": "open", "id": {"$nin": loaded}}, {"$set": {"status": "cancelled"}})
