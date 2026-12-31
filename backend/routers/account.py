"""Account deletion (required by Google Play for apps with sign-in).

Soft deletion: the person's rides, requests and messages stay for the other travellers'
history but are anonymised; open rides and requests are cancelled (seats released),
sessions are ended, the email link is removed and the website login is deleted, so signing
up again starts a brand-new account.
"""

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from clerk_auth import clerk_delete_user, require_user
from lib.db import db
from lib.notify import notify
from lib.resplit import resplit
from company.people import person_leaves
from company.projects import forget_person
from lib.seats import change_status, release
from models.auth import AccountDeleted

logger = logging.getLogger(__name__)
router = APIRouter(tags=["account"])

DELETED = "Deleted user"
OPEN = ["pending", "accepted", "confirmed"]


@router.post("/me/delete-account", response_model=AccountDeleted)
async def delete_account(user: dict = Depends(require_user)):
    uid = user["user_id"]
    now = datetime.now(timezone.utc)

    # 1. Cancel open requests / journeys (give seats back) and tell the other traveller.
    cancelled = 0
    async for c in db.connections.find({"$or": [{"host_id": uid}, {"requester_id": uid}], "status": {"$in": OPEN}}, {"_id": 0}):
        c = await change_status(c["id"], OPEN, {"status": "cancelled"})
        if not c:
            continue
        if c["status"] == "confirmed":
            await release(c)
        if c["status"] == "confirmed":
            await resplit(c.get("vehicle_ride_id") or c["to_ride"]["id"])
        other = c["requester_id"] if c["host_id"] == uid else c["host_id"]
        await notify(other, "cancelled", "A traveller left TRAVEL WITH SHARE", "Your shared ride request with them was cancelled.", f"/requests/{c['id']}")
        cancelled += 1

    if await db.employees.find_one({"user_id": uid, "status": "active"}, {"_id": 1}):
        await person_leaves(uid)
    await forget_person(uid)
    # Work days stay counted for the company, without the reasons the person wrote.
    await db.work_requests.update_many({"user_id": uid}, {"$set": {"data.reason": "(removed)", "history": []}})

    # 2. Cancel their open rides; anonymise names everywhere.
    await db.rides.update_many({"owner_id": uid, "status": {"$in": ["active", "full"]}}, {"$set": {"status": "cancelled", "updated_at": now}})
    await db.rides.update_many({"owner_id": uid}, {"$set": {"owner_name": DELETED, "vehicle_note": None, "women_only": False}})
    await db.connections.update_many({"host_id": uid}, {"$set": {"host_name": DELETED, "to_ride.owner_name": DELETED}})
    await db.connections.update_many({"requester_id": uid}, {"$set": {"requester_name": DELETED, "from_ride.owner_name": DELETED, "message": None}})
    await db.messages.update_many({"sender_id": uid}, {"$set": {"sender_name": DELETED, "text": "(message removed)"}})
    await db.ratings.update_many({"rater_id": uid}, {"$set": {"comment": None}})
    await db.live_locations.delete_many({"user_id": uid})
    # Goods: remove documents and personal details, close open trips and parcels.
    await db.goods_carriers.delete_many({"user_id": uid})
    await db.goods_trips.update_many({"carrier_id": uid}, {"$set": {"status": "cancelled", "carrier_name": DELETED}})
    await db.parcels.update_many({"$or": [{"sender_id": uid}, {"carrier_id": uid}], "status": {"$in": ["requested", "accepted"]}}, {"$set": {"status": "cancelled"}})
    await db.parcels.update_many({"sender_id": uid}, {"$set": {"sender_name": DELETED, "sender_phone": "", "receiver_name": "-", "receiver_phone": ""}})
    await db.parcels.update_many({"carrier_id": uid}, {"$set": {"carrier_name": DELETED}})
    await db.trip_shares.delete_many({"user_id": uid})
    await db.help_messages.delete_many({"user_id": uid})
    await db.food_stars.delete_many({"user_id": uid})
    await db.ride_alerts.delete_many({"user_id": uid})
    await db.chat_seen.delete_many({"user_id": uid})
    await db.web_push.delete_many({"user_id": uid})
    await db.blocks.delete_many({"$or": [{"user_id": uid}, {"blocked_id": uid}]})
    await db.profiles.update_one({"user_id": uid}, {"$set": {"photo_url": None}})
    await db.push_tokens.update_many({"user_id": uid}, {"$set": {"disabled": True, "updated_at": now}})
    await db.contact_offers.update_many({"user_id": uid}, {"$set": {"phone": None, "name": DELETED, "withdrawn_at": now}})

    # 3. Personal data: profile, alerts, sessions, account link.
    await db.profiles.update_one({"user_id": uid}, {"$set": {"gender": "undisclosed", "deleted_at": now}})
    await db.notifications.update_many({"user_id": uid}, {"$set": {"read": True, "body": "", "deleted_at": now}})
    await db.user_sessions.update_many({"user_id": uid}, {"$set": {"expires_at": now}})
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0}) or {}
    clerk_id = doc.get("clerk_id") or (user.get("claims") or {}).get("sub")
    await db.users.update_one(
        {"user_id": uid},
        {"$set": {"deleted_at": now, "name": None, "picture": None}, "$unset": {"email": "", "clerk_id": "", "admin_role": "", "staff_name": "", "work_paused_at": "", "is_admin": ""}},
        upsert=True,
    )
    login_removed = False
    if clerk_id:
        login_removed = await run_in_threadpool(clerk_delete_user, clerk_id)
        if not login_removed:
            logger.warning("Clerk user %s could not be deleted", clerk_id)
    return AccountDeleted(ok=True, cancelled_requests=cancelled, website_login_removed=login_removed)
