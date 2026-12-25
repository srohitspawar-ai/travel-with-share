"""Seat bookkeeping for confirmed shared journeys.

The *vehicle ride* (booked cab, own car, or the planner who agreed to book) gives up
`party_size` seats; the *passenger ride* stops searching (seats_available 0, status full).
Cancelling a confirmed journey reverses both.
"""

from typing import Optional

from lib.db import db
from models.rides import utcnow


async def change_status(conn_id: str, allowed: list[str], update: dict) -> Optional[dict]:
    """Moves a request on only if it is still in one of the `allowed` statuses, and returns it as it was before.

    Two taps at the same moment both read "pending", but only one of them gets the request here; the other gets None.
    Seats are taken or given back only by the one that got it."""
    return await db.connections.find_one_and_update(
        {"id": conn_id, "status": {"$in": allowed}}, {"$set": {**update, "updated_at": utcnow()}}, projection={"_id": 0}
    )


async def reserve(vehicle_ride_id: str, passenger_ride_id: str, party: int) -> bool:
    res = await db.rides.find_one_and_update(
        {"id": vehicle_ride_id, "status": "active", "deleted_at": None, "seats_available": {"$gte": party}},
        {"$inc": {"seats_available": -party}},
        projection={"_id": 0, "seats_available": 1},
    )
    if res is None:
        return False
    if res["seats_available"] - party <= 0:
        await db.rides.update_one({"id": vehicle_ride_id}, {"$set": {"status": "full"}})
    await db.rides.update_one(
        {"id": passenger_ride_id, "status": {"$in": ["active", "full"]}},
        {"$set": {"seats_available": 0, "status": "full"}},
    )
    return True


async def release(conn: dict) -> None:
    """Undo `reserve` for a confirmed connection document (dict from Mongo)."""
    vehicle = conn.get("vehicle_ride_id") or conn["to_ride"]["id"]
    passenger = conn["from_ride"]["id"] if vehicle == conn["to_ride"]["id"] else conn["to_ride"]["id"]
    party = conn.get("party_size", 1)
    await db.rides.update_one(
        {"id": vehicle, "status": {"$in": ["active", "full"]}},
        {"$inc": {"seats_available": party}, "$set": {"status": "active"}},
    )
    p = await db.rides.find_one({"id": passenger}, {"_id": 0, "seats_total": 1, "status": 1})
    if p and p["status"] in ("active", "full"):
        await db.rides.update_one({"id": passenger}, {"$set": {"seats_available": p["seats_total"], "status": "active"}})
