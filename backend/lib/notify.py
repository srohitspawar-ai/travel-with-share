"""In-app alerts: write notifications and run 'new match' discovery for newly visible rides."""

import time
import asyncio
import logging

from lib.autoclose import close_old_rides
from lib.blocks import blocked_ids
from lib.db import db
from lib.matching import breakdown, radius_query
from models.rides import Notification, Ride, utcnow, not_started

logger = logging.getLogger(__name__)


async def notify(user_id: str, kind: str, title: str, body: str, link: str, ride_id: str | None = None) -> None:
    try:
        await db.notifications.insert_one(
            Notification(user_id=user_id, kind=kind, title=title, body=body, link=link, ride_id=ride_id).model_dump()
        )
    except Exception:  # alerts are best-effort — never fail the user's action
        logger.exception("notify failed")
    _push_later(user_id, title, body, link)


_pending: set[asyncio.Task] = set()


def _push_later(user_id: str, title: str, body: str, link: str) -> None:
    """Phone push for the same alert, sent in the background so the user's action never waits."""
    from routers.push import send_push  # local: avoids import cycle

    async def run() -> None:
        try:
            await send_push([user_id], {"title": title[:80], "message": (body or title)[:180], "action_url": link})
        except Exception as e:
            logger.warning("Push failed (non-blocking): %s", type(e).__name__)

    task = asyncio.create_task(run())
    _pending.add(task)
    task.add_done_callback(_pending.discard)


def _short(label: str) -> str:
    return label.split(",")[0]


async def announce_matches(ride: Ride) -> int:
    """Tell the new ride's owner and every compatible existing traveller about the match."""
    now = utcnow()
    from datetime import timedelta

    window = timedelta(minutes=ride.preferences.time_window_min)
    query = radius_query(ride, ride.preferences, ride.owner_id, max(ride.departure_at - window, not_started()), ride.departure_at + window)
    query["visible_from"] = {"$not": {"$gt": now}}
    docs = await db.rides.find(query, {"_id": 0}).limit(100).to_list(100)
    count = 0
    blocked = set(await blocked_ids(ride.owner_id))
    for d in docs:
        other = Ride(**d)
        if other.owner_id in blocked:
            continue
        bd, ok = breakdown(ride, other, ride.preferences)
        if not ok:
            continue
        count += 1
        await notify(
            other.owner_id, "match", f"New match: {ride.owner_name}",
            f"Heading to {_short(ride.destination.label)} · {round(bd.route_overlap_pct)}% route overlap",
            f"/matches?ride={other.id}",
            ride_id=ride.id,
        )
    if count:
        await notify(
            ride.owner_id, "match", f"{count} traveller{'s' if count > 1 else ''} going your way",
            f"Matches found for {_short(ride.pickup.label)} → {_short(ride.destination.label)}",
            f"/matches?ride={ride.id}",
        )
    return count


CHECK_EVERY_S = 30
_last_check = 0.0


async def release_due_rides() -> None:
    """Arrival-mode rides become visible at landing time: announce them once.
    Called lazily from polling endpoints (no background scheduler needed)."""
    # Every phone polls every few seconds; the check itself only needs to run now and then.
    global _last_check
    if _last_check and time.monotonic() - _last_check < CHECK_EVERY_S:
        return
    _last_check = time.monotonic()
    await close_old_rides()
    from lib.ride_alerts import tell_waiting  # local: it imports notify

    now = utcnow()
    due = await db.rides.find(
        {"status": "active", "deleted_at": None, "visible_from": {"$lte": now}, "announced": {"$ne": True}}, {"_id": 0}
    ).to_list(50)
    for d in due:
        claimed = await db.rides.update_one({"id": d["id"], "announced": {"$ne": True}}, {"$set": {"announced": True}})
        if not claimed.modified_count:
            continue
        ride = Ride(**d)
        await notify(ride.owner_id, "broadcast", "Your ride is now live", f"People can see your ride from {_short(ride.pickup.label)} now.", f"/matches?ride={ride.id}")
        await announce_matches(ride)
        await tell_waiting(ride)
