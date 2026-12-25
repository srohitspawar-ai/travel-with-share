"""Parcel photos take most of the database, so they go some time after the parcel is finished.

The parcel itself (what, from, to, price, rating) stays. A reported parcel keeps its photos: they are the proof."""

import logging
from datetime import timedelta

from lib.db import db
from models.rides import utcnow

logger = logging.getLogger(__name__)

KEEP = timedelta(days=30)
EVERY = timedelta(hours=1)
_last = None


async def remove_old_photos() -> None:
    """Called lazily from a page people open often; does its work at most once an hour."""
    global _last
    now = utcnow()
    if _last and now - _last < EVERY:
        return
    _last = now
    try:
        reported = [i for i in await db.reports.distinct("parcel_id") if i]
        old = now - KEEP
        res = await db.parcels.update_many(
            {
                "departure_at": {"$lt": old}, "photo": {"$exists": True}, "id": {"$nin": reported},
                # A finished parcel only. One that is still on board is never touched, however old.
                "$or": [{"status": {"$in": ["cancelled", "declined"]}}, {"status": "delivered", "delivered_at": {"$lt": old}}, {"status": "delivered", "delivered_at": None}],
            },
            {"$unset": {"photo": "", "pickup_photo": "", "delivery_photo": ""}},
        )
        if res.modified_count:
            logger.info("Removed photos of %s old parcels", res.modified_count)
    except Exception as exc:  # cleaning up must never break the page that triggered it
        logger.warning("Old photos not removed: %s", type(exc).__name__)
