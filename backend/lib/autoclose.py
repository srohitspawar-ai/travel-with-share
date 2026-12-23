"""Rides nobody marked Completed are closed a few hours after they should have ended."""

import logging
from datetime import timedelta

from lib.db import db
from models.rides import Ride, as_utc, utcnow

GRACE = timedelta(hours=6)
logger = logging.getLogger(__name__)


async def close_old_rides() -> None:
    """Called lazily from polling endpoints (no background scheduler needed)."""
    from routers.rides import _complete_connections  # local: avoids import cycle

    now = utcnow()
    docs = await db.rides.find(
        {"status": {"$in": ["active", "full"]}, "deleted_at": None, "departure_at": {"$lt": now - GRACE}}, {"_id": 0}
    ).to_list(50)
    for d in docs:
        try:
            ride = Ride(**d)
            if as_utc(ride.departure_at) + timedelta(minutes=ride.route.duration_min) + GRACE > now:
                continue
            claimed = await db.rides.update_one({"id": ride.id, "status": ride.status}, {"$set": {"status": "completed"}})
            if claimed.modified_count:
                await _complete_connections(ride, ride.owner_id)
        except Exception:  # one bad old record must never break the page that triggered this
            logger.exception("Could not auto-close ride %s", d.get("id"))
