"""Rides nobody ended are closed soon after they should have arrived.

Arrival time = the time it left + the driving time of its road. A phone that is still sending its
place keeps a ride open, so a late or slow ride is never closed under someone who is travelling.
"""

import logging
from datetime import datetime, timedelta

from lib.db import db
from lib.traffic import drive_minutes
from models.rides import Ride, as_utc, utcnow

GRACE = timedelta(minutes=30)  # after the arrival time, at least
GRACE_STARTED = timedelta(hours=2)  # the start code was used: the ride is real, so allow for traffic
STILL_MOVING = timedelta(minutes=20)
logger = logging.getLogger(__name__)


def ride_times(departure_at: datetime, route: dict) -> tuple[datetime, datetime, datetime]:
    """(leaves, should arrive, closes by itself). A long trip gets more room: a quarter of its driving time."""
    leaves, drive = as_utc(departure_at), timedelta(minutes=drive_minutes(route.get("distance_km") or 0, departure_at, route.get("duration_min") or 0))
    return leaves, leaves + drive, leaves + drive + max(GRACE, drive / 4)


async def _is_over(ride: Ride, now) -> bool:
    leaves, arrives, closes = ride_times(ride.departure_at, ride.route.model_dump(include={"distance_km", "duration_min"}))
    drive = arrives - leaves
    if closes > now:
        return False
    conns = await db.connections.find(
        {"$or": [{"from_ride.id": ride.id}, {"to_ride.id": ride.id}], "status": "confirmed"}, {"_id": 0, "id": 1, "vehicle_ride_id": 1}
    ).to_list(50)
    # Someone who gets off partway has a shorter road of their own, but travels until the vehicle's ride closes.
    vehicles = [c["vehicle_ride_id"] for c in conns if c.get("vehicle_ride_id") not in (None, ride.id)]
    if vehicles and await db.rides.find_one({"id": {"$in": vehicles}, "status": {"$in": ["active", "full"]}, "deleted_at": None}, {"_id": 1}):
        return False
    ids = [c["id"] for c in conns]
    if not ids:
        return True
    started = [as_utc(c["started_at"]) for c in await db.ride_codes.find({"connection_id": {"$in": ids}}, {"_id": 0, "started_at": 1}).to_list(50) if c.get("started_at")]
    if started and max(leaves, *started) + drive + GRACE_STARTED > now:
        return False
    seen = await db.live_locations.find_one({"connection_id": {"$in": ids}, "updated_at": {"$gt": now - STILL_MOVING}}, {"_id": 1})
    return not seen


async def close_old_rides() -> None:
    """Called lazily from polling endpoints (no background scheduler needed)."""
    from routers.rides import _complete_connections  # local: avoids import cycle

    now = utcnow()
    docs = await db.rides.find(
        {"status": {"$in": ["active", "full"]}, "deleted_at": None, "departure_at": {"$lt": now - GRACE}}, {"_id": 0}
    ).sort("departure_at", 1).to_list(200)
    for d in docs:
        try:
            ride = Ride(**d)
            if not await _is_over(ride, now):
                continue
            claimed = await db.rides.update_one({"id": ride.id, "status": ride.status}, {"$set": {"status": "completed"}})
            if claimed.modified_count:
                await _complete_connections(ride, ride.owner_id)
        except Exception:  # one bad old record must never break the page that triggered this
            logger.exception("Could not auto-close ride %s", d.get("id"))
