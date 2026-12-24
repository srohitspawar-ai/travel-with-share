"""In-app notifications (alerts bell)."""

from datetime import timedelta

from fastapi import APIRouter, Depends

from clerk_auth import require_user
from lib.db import db
from lib.notify import release_due_rides
from models.rides import Notification, NotificationList, utcnow

router = APIRouter(prefix="/notifications", tags=["notifications"])

KEEP_AFTER_READ = timedelta(minutes=2)


@router.get("", response_model=NotificationList)
async def list_notifications(user: dict = Depends(require_user)):
    await release_due_rides()
    uid = user["user_id"]
    # A read alert stays for two minutes, then goes. Old alerts about a ride that is over are never shown.
    docs = await db.notifications.find(
        {"user_id": uid, "$or": [{"read": False}, {"read_at": {"$gte": utcnow() - KEEP_AFTER_READ}}]}, {"_id": 0}
    ).sort("created_at", -1).to_list(200)
    docs = await _current(docs)
    return NotificationList(unread=sum(not d["read"] for d in docs), items=[Notification(**d) for d in docs[:50]])


def _after(link: str, prefix: str) -> str | None:
    return link[len(prefix):] if link.startswith(prefix) else None


async def _current(docs: list[dict]) -> list[dict]:
    """Drop alerts about cancelled or deleted rides and requests. The alert saying so is kept."""
    conn_ids = [c for d in docs if (c := _after(d["link"], "/requests/"))]
    conns = []
    if conn_ids:
        conns = await db.connections.find(
            {"id": {"$in": conn_ids}}, {"_id": 0, "id": 1, "status": 1, "from_ride.id": 1, "to_ride.id": 1}
        ).to_list(200)
    ride_ids = [r for d in docs for r in (_after(d["link"], "/matches?ride="), d.get("ride_id")) if r]
    ride_ids += [c[side]["id"] for c in conns for side in ("from_ride", "to_ride")]
    gone, deleted, done = set(), set(), set()
    if ride_ids:
        async for r in db.rides.find({"id": {"$in": ride_ids}}, {"_id": 0, "id": 1, "status": 1, "deleted_at": 1}):
            if r.get("deleted_at"):
                deleted.add(r["id"])
            if r.get("status") == "completed":
                done.add(r["id"])
            if r.get("deleted_at") or r.get("status") == "cancelled":
                gone.add(r["id"])
    closed = {
        c["id"] for c in conns
        if c["status"] in ("cancelled", "declined") or {c["from_ride"]["id"], c["to_ride"]["id"]} & deleted
    }
    # The chat closes with the ride, so its messages leave the bell too.
    over = {c["id"] for c in conns if {c["from_ride"]["id"], c["to_ride"]["id"]} & done}
    docs = [d for d in docs if d["kind"] not in ("message", "contact") or _after(d["link"], "/requests/") not in over]
    return [
        d for d in docs
        if d["kind"] in ("cancelled", "declined")
        or not (
            _after(d["link"], "/requests/") in closed
            or _after(d["link"], "/matches?ride=") in gone
            or d.get("ride_id") in gone
        )
    ]


@router.post("/read-all", response_model=NotificationList)
async def read_all(user: dict = Depends(require_user)):
    await db.notifications.update_many({"user_id": user["user_id"], "read": False}, {"$set": {"read": True, "read_at": utcnow()}})
    return await list_notifications(user)


@router.post("/{notification_id}/read", response_model=NotificationList)
async def read_one(notification_id: str, user: dict = Depends(require_user)):
    await db.notifications.update_one({"id": notification_id, "user_id": user["user_id"], "read": False}, {"$set": {"read": True, "read_at": utcnow()}})
    return await list_notifications(user)
