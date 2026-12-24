"""One ride at a time: a traveller finishes (or cancels) the current ride before starting another."""

from lib.autoclose import close_old_rides
from lib.db import db

LIVE = ["active", "full"]
OVER = ("completed", "cancelled")
PUBLISHED = "You already have a published ride. If you have reached, finish it. If you are not going, cancel it in My rides. Then you can publish or join another."
JOINED = "You have already joined a ride. It completes by itself after the reaching time. If you need another ride sooner, ask the ride owner to finish it, or cancel it."


async def own_ride(user_id: str) -> dict | None:
    """A ride this user published themselves (not one created for them by a join request)."""
    return await db.rides.find_one(
        {"owner_id": user_id, "status": {"$in": LIVE}, "deleted_at": None, "from_interest": {"$ne": True}}, {"_id": 0}
    )


async def joined_ride(user_id: str) -> bool:
    """Is the user a confirmed passenger on a ride that is not over yet?"""
    conns = await db.connections.find(
        {"$or": [{"host_id": user_id}, {"requester_id": user_id}], "status": "confirmed"}, {"_id": 0}
    ).to_list(100)
    for c in conns:
        mine = c["to_ride"]["id"] if c["host_id"] == user_id else c["from_ride"]["id"]
        if mine == (c.get("vehicle_ride_id") or c["to_ride"]["id"]):
            continue  # their own vehicle — they are the one giving the ride
        ids = [c["to_ride"]["id"], c["from_ride"]["id"]]
        rides = await db.rides.find({"id": {"$in": ids}}, {"_id": 0, "status": 1, "deleted_at": 1}).to_list(2)
        if len(rides) == 2 and not any(r.get("deleted_at") or r.get("status") in OVER for r in rides):
            return True
    return False


async def publish_block(user_id: str) -> str | None:
    await close_old_rides()
    if await joined_ride(user_id):
        return JOINED
    return PUBLISHED if await own_ride(user_id) else None


async def drop_auto_ride(ride_id: str) -> None:
    """A ride created only to carry a join request goes away with the request."""
    await db.rides.update_one({"id": ride_id, "from_interest": True, "status": {"$in": LIVE}}, {"$set": {"status": "cancelled"}})
