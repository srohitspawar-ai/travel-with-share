"""Tell me when a ride comes: a traveller found no ride, so the next one on that route is told to them."""

import logging
import os
from zoneinfo import ZoneInfo

from lib.blocks import blocked_ids
from lib.db import db
from lib.notify import notify
from lib.onway import auto_radius_km, near_ends, ride_line
from lib.geo import haversine_km
from lib.profiles import gender_of
from models.rides import Ride, utcnow

logger = logging.getLogger(__name__)
ALERT_KM = 20  # nearer than the search looks: an alert for a ride from another town is only noise
BOX_DEG = 0.25  # a little more than ALERT_KM


def _short(label: str) -> str:
    return label.split(",")[0]


def _fits_vehicle(ride: Ride, vehicle: str | None) -> bool:
    if vehicle == "cab":
        return ride.participation in ("will_book", "booked")
    if vehicle:
        return ride.participation == "own_car" and (ride.vehicle_type == "bike") == (vehicle == "bike")
    return True


async def tell_waiting(ride: Ride) -> int:
    """Called once, when the ride becomes visible. Never fails the publisher's action."""
    if ride.participation == "join":
        return 0
    try:
        return await _tell(ride)
    except Exception:
        logger.exception("ride alerts failed")
        return 0


async def _tell(ride: Ride) -> int:
    line = ride_line(ride)
    lngs, lats = [p[0] for p in line], [p[1] for p in line]
    near = {"$gte": min(lats) - BOX_DEG, "$lte": max(lats) + BOX_DEG}
    waiting = db.ride_alerts.find({"expires_at": {"$gt": utcnow()}, "user_id": {"$ne": ride.owner_id}, "pickup.point.lat": near}, {"_id": 0})
    skip = set(await blocked_ids(ride.owner_id))
    at = ride.departure_at.astimezone(ZoneInfo(os.environ.get("APP_TZ", "Asia/Kolkata")))
    when = f"{at:%a} {at.day} {at:%b}, {at.hour % 12 or 12}:{at:%M} {'am' if at.hour < 12 else 'pm'}"
    price = f", {'₹' if ride.currency == 'INR' else ride.currency + ' '}{ride.seat_price:,.0f}" if ride.seat_price else ""
    told: set[str] = set()
    async for w in waiting:
        a, b = ((w[k]["point"]["lng"], w[k]["point"]["lat"]) for k in ("pickup", "destination"))
        if w["user_id"] in told | skip or not min(lngs) - BOX_DEG <= a[0] <= max(lngs) + BOX_DEG or not _fits_vehicle(ride, w["vehicle"]):
            continue
        reach = min(ALERT_KM, auto_radius_km(haversine_km(a, b)))
        if near_ends(line, a, b, reach, reach) is None or (ride.women_only and await gender_of(w["user_id"]) != "female"):
            continue
        told.add(w["user_id"])
        await notify(w["user_id"], "match", "A ride for you", f"{_short(ride.pickup.label)} → {_short(ride.destination.label)}, {when}{price}", f"/ride/{ride.id}", ride_id=ride.id)
    return len(told)
