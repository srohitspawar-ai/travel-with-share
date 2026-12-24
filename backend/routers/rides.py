"""Ride broadcasts + smart matching."""

import asyncio
import math
from datetime import datetime, timedelta, timezone
import os
from zoneinfo import ZoneInfo
from typing import Literal, Optional

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query

from clerk_auth import require_user
from lib.db import db
from lib.matching import breakdown, radius_query
from lib.notify import announce_matches, notify, release_due_rides
from lib.osm import road_route
from lib.passengers import passengers
from lib.blocks import blocked_ids
from lib.busy import PUBLISHED, own_ride, publish_block
from lib.resplit import resplit
from lib.seats import release
from lib.fare import calculate
from lib.profiles import gender_of, rating_summaries, with_ratings
from models.profile import PublicRide
from models.search import RideReport, RideSearchResult
from lib.geo import haversine_km, nearest, nearest_each, resample, running_km
from models.rides import (
    MarkBooked,
    FareInput,
    Match,
    Ride,
    RideCreate,
    RidePreferences,
    RideUpdate,
    RouteInfo,
    as_utc,
    not_started,
    utcnow,
)

router = APIRouter(prefix="/rides", tags=["rides"])

OPEN_STATUSES = ["pending", "accepted", "confirmed"]


def _geo(place) -> dict:
    return {"type": "Point", "coordinates": [place.point.lng, place.point.lat]}


async def get_ride_or_404(ride_id: str) -> Ride:
    doc = await db.rides.find_one({"id": ride_id, "deleted_at": None}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Ride not found")
    return Ride(**doc)


@router.post("", response_model=Ride, status_code=201)
async def broadcast_ride(body: RideCreate, user: dict = Depends(require_user)):
    departure = as_utc(body.departure_at)
    if departure < utcnow() - timedelta(minutes=10):
        raise HTTPException(status_code=400, detail="Departure time must be in the future")
    if (body.pickup.point.lat, body.pickup.point.lng) == (body.destination.point.lat, body.destination.point.lng):
        raise HTTPException(status_code=400, detail="Pickup and destination must be different")

    if reason := await publish_block(user["user_id"]):
        raise HTTPException(status_code=409, detail=reason)

    gender = await gender_of(user["user_id"])
    if body.women_only and gender != "female":
        raise HTTPException(status_code=400, detail="Women-only rides can be broadcast by women — set your profile first")
    route = await road_route(
        (body.pickup.point.lng, body.pickup.point.lat),
        (body.destination.point.lng, body.destination.point.lat),
    )
    ride = Ride(
        owner_id=user["user_id"],
        owner_name=body.owner_name.strip(),
        participation=body.participation,
        mode=body.mode,
        pickup=body.pickup,
        destination=body.destination,
        departure_at=departure,
        seats_total=body.seats_total,
        seats_available=body.seats_total,
        seat_price=body.seat_price if body.participation != "join" else None,
        booked_fare=body.booked_fare if body.participation == "booked" else None,
        estimated_fare=body.estimated_fare if body.participation == "will_book" else None,
        fuel_cost_per_km=body.fuel_cost_per_km if body.participation == "own_car" else None,
        vehicle_note=body.vehicle_note,
        preferences=body.preferences,
        currency=body.currency.upper(),
        route=RouteInfo(**route),
        arrival=body.arrival,
        women_only=body.women_only,
        vehicle_type=body.vehicle_type,
        owner_gender=gender,
        # Arrival mode: stay hidden from others until the traveller lands.
        visible_from=body.arrival.arrival_at if body.arrival and body.arrival.arrival_at > utcnow() else None,
    )
    doc = ride.model_dump()
    doc["pickup_geo"] = _geo(ride.pickup)
    doc["destination_geo"] = _geo(ride.destination)
    doc["announced"] = ride.visible_from is None
    # Kept off the Ride model so search results never show it; only a confirmed rider sees it.
    doc["vehicle_number"] = (body.vehicle_number or "").strip().upper() or None
    await db.rides.insert_one(doc)
    if ride.visible_from is None:
        await announce_matches(ride)
    return ride


@router.get("/blocker")
async def publish_blocker(user: dict = Depends(require_user)) -> dict:
    """Why this user cannot publish right now, or null."""
    reason = await publish_block(user["user_id"])
    mine = await own_ride(user["user_id"]) if reason == PUBLISHED else None
    return {"reason": reason, "ride_id": mine["id"] if mine and as_utc(mine["departure_at"]) <= utcnow() else None}  # already left: can be finished right there


@router.get("/mine", response_model=list[Ride])
async def my_rides(user: dict = Depends(require_user)):
    docs = await db.rides.find({"owner_id": user["user_id"], "deleted_at": None}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [Ride(**d) for d in docs]


@router.get("/open", response_model=list[Ride])
async def open_rides(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lng: Optional[float] = Query(default=None, ge=-180, le=180),
    radius_km: float = Query(default=20, ge=0.1, le=200),
    kind: Optional[Literal["organisers", "joiners"]] = Query(default=None),
    user: dict = Depends(require_user),
):
    """Upcoming broadcasts from other travellers (real data only), optionally near a point."""
    await release_due_rides()
    query: dict = {
        "status": "active",
        "deleted_at": None,
        "seats_available": {"$gt": 0},
        "owner_id": {"$nin": [user["user_id"], *await blocked_ids(user["user_id"])]},
        "departure_at": {"$gte": not_started()},
        "visible_from": {"$not": {"$gt": utcnow()}},
    }
    if await gender_of(user["user_id"]) != "female":
        query["women_only"] = {"$ne": True}
    if kind == "organisers":
        query["participation"] = {"$in": ["will_book", "booked", "own_car"]}
    elif kind == "joiners":
        query["participation"] = "join"
    if lat is not None and lng is not None:
        query["pickup_geo"] = {"$geoWithin": {"$centerSphere": [[lng, lat], radius_km / 6378.1]}}
    docs = await db.rides.find(query, {"_id": 0}).sort("departure_at", 1).to_list(50)
    return await with_ratings([Ride(**d) for d in docs])


SAME_ROAD_KM = 2.0  # how close two routes must run to count as the same stretch


def _shared_km(ride_line: list[tuple[float, float]], mine: np.ndarray, cum: list[float]) -> float:
    """Longest stretch of `mine` (km) that the ride also drives, in the same direction.
    `cum` is the distance covered at each point of `mine`."""
    tol = max(SAME_ROAD_KM, cum[-1] / max(len(mine) - 1, 1))
    pad = tol / 90  # km → degrees, generous; skips rides that cannot be close
    pts = np.asarray(ride_line, dtype=float)
    if not ((pts >= mine.min(axis=0) - pad) & (pts <= mine.max(axis=0) + pad)).all(axis=1).any():
        return 0.0
    best, first, last = 0.0, None, -1
    for i, d in zip(*(x.tolist() for x in nearest_each(pts, mine))):
        if d > tol or i < last:  # left the route, or heading back the other way
            first, last = None, -1
        if d <= tol:
            first = i if first is None else first
            last = i
            best = max(best, cum[i] - cum[first])
    return best


def share_cost(ride: Ride, seats: int) -> tuple[float | None, str | None]:
    """Expected cost per seat after joining: trip cost ÷ (owner + already confirmed + you)."""
    if ride.seat_price is not None:
        return round(ride.seat_price), "seat"
    if ride.booked_fare:
        total, basis = ride.booked_fare, "booked"
    elif ride.estimated_fare:
        total, basis = ride.estimated_fare, "estimate"
    elif ride.fuel_cost_per_km:
        total, basis = ride.fuel_cost_per_km * ride.route.distance_km, "fuel"
    else:
        return None, None
    people = 1 + (ride.seats_total - ride.seats_available) + seats
    return round(total / people), basis


NEAR_KM = 10
FAR_KM = 50


def auto_radius_km(trip_km: float) -> float:
    """How far around From and To to look: the city itself on a short trip, up to the nearby
    talukas and district (50 km) on a long one. Half the trip at most, or a 10 km city ride
    would be offered rides from towns further away than the whole journey."""
    return min(FAR_KM, max(NEAR_KM, trip_km / 2))


def _progress_km(a: tuple, b: tuple, on: tuple, off: tuple) -> float:
    """How far getting on and off here takes you in your own direction (negative = backwards)."""
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    mx, my = (b[0] - a[0]) * k, b[1] - a[1]
    rx, ry = (off[0] - on[0]) * k, off[1] - on[1]
    length = math.hypot(mx, my)
    return (mx * rx + my * ry) / length * 111.2 if length else 0.0


@router.get("/search", response_model=list[RideSearchResult])
async def search_rides(
    from_lat: float = Query(ge=-90, le=90),
    from_lng: float = Query(ge=-180, le=180),
    to_lat: float = Query(ge=-90, le=90),
    to_lng: float = Query(ge=-180, le=180),
    date: Optional[str] = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    from_radius_km: Optional[float] = Query(default=None, ge=0.1, le=50),
    to_radius_km: Optional[float] = Query(default=None, ge=0.1, le=50),
    seats: int = Query(default=1, ge=1, le=6),
    vehicle: Optional[Literal["car", "bike", "cab"]] = Query(default=None),
    leaving_after: Optional[str] = Query(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$"),
    user: dict = Depends(require_user),
):
    """Published rides (booked cab, planned cab or own car) going the same way — no booking or
    vehicle needed to search. A ride matches when your origin and destination are near its
    start / end OR on its road route, in the right order. Rides that only share a
    stretch of YOUR road route are returned too, flagged `part_of_route`."""
    await release_due_rides()
    now = utcnow()
    a, b = (from_lng, from_lat), (to_lng, to_lat)
    trip_km = haversine_km(a, b)
    auto = auto_radius_km(trip_km)
    from_radius_km, to_radius_km = from_radius_km or auto, to_radius_km or auto
    # None of these depends on another, so they wait together instead of in turn.
    blocked, gender, my_route = await asyncio.gather(blocked_ids(user["user_id"]), gender_of(user["user_id"]), road_route(a, b))
    query: dict = {
        "status": "active",
        "deleted_at": None,
        "seats_available": {"$gte": seats},
        "owner_id": {"$nin": [user["user_id"], *blocked]},
        "participation": {"$in": ["will_book", "booked", "own_car"]},
        "visible_from": {"$not": {"$gt": now}},
        "departure_at": {"$gte": not_started()},
    }
    if vehicle == "cab":
        query["participation"] = {"$in": ["will_book", "booked"]}
    elif vehicle:
        query["participation"] = "own_car"
        query["vehicle_type"] = "bike" if vehicle == "bike" else {"$ne": "bike"}
    app_tz = ZoneInfo(os.environ.get("APP_TZ", "Asia/Kolkata"))
    if date:
        start = datetime.fromisoformat(date).replace(tzinfo=app_tz)
        start_utc = start.astimezone(timezone.utc)
        query["departure_at"] = {"$gte": max(start_utc, not_started()), "$lt": start_utc + timedelta(days=1)}
    if gender != "female":
        query["women_only"] = {"$ne": True}
    docs = await db.rides.find(query, {"_id": 0}).sort("departure_at", 1).to_list(500)

    mine_line = np.array([a, *resample(my_route["geometry"] or [a, b], 200), b], dtype=float)
    mine_km = running_km(mine_line).tolist()
    min_shared = min(5.0, 0.5 * mine_km[-1])
    hits: list[tuple[Ride, float, float, bool, float | None]] = []
    for d in docs:
        ride = Ride(**d)
        # Time of day in the app's time zone, with or without a travel date.
        if leaving_after and ride.departure_at.astimezone(app_tz).strftime("%H:%M") < leaving_after:
            continue
        start_pt = (ride.pickup.point.lng, ride.pickup.point.lat)
        end_pt = (ride.destination.point.lng, ride.destination.point.lat)
        line = resample([tuple(c) for c in ride.route.geometry] or [start_pt, end_pt], 200)
        line = [start_pt, *line, end_pt]
        (ia, ib), (da, db_) = (x.tolist() for x in nearest_each([a, b], line))
        far = max(da, db_) > NEAR_KM
        if da > from_radius_km or db_ > to_radius_km or ia >= ib or (far and _progress_km(a, b, line[ia], line[ib]) < trip_km / 2):
            shared = _shared_km(resample(line, 100), mine_line, mine_km)
            if shared > 0 and shared >= min_shared:
                off_start, off_end = nearest(start_pt, mine_line)[1], nearest(end_pt, mine_line)[1]
                hits.append((ride, round(off_start, 2), round(off_end, 2), True, round(shared, 1)))
            continue
        # "On the way" = you get on / off partway along the route, not just near its start / end.
        sa, sb = haversine_km(a, start_pt), haversine_km(b, end_pt)
        on_way = (sa > 3 and da < sa - 2) or (sb > 3 and db_ < sb - 2)
        hits.append((ride, round(da, 2), round(db_, 2), on_way, None))
    await with_ratings([h[0] for h in hits])  # attaches owner ratings in place
    mine = {
        c["to_ride"]["id"]: c
        async for c in db.connections.find(
            {"requester_id": user["user_id"], "to_ride.id": {"$in": [h[0].id for h in hits]}, "status": {"$in": ["pending", "accepted", "confirmed"]}},
            {"_id": 0, "id": 1, "status": 1, "to_ride.id": 1},
        )
    }
    riders = await passengers([h[0].id for h in hits], user["user_id"], set(await blocked_ids(user["user_id"])))
    out = []
    for ride, fk, tk, ow, shared in hits:
        ride.route.geometry = []  # large, and the result list draws no road; GET /rides/{id} has it
        cost, basis = share_cost(ride, seats)
        req = mine.get(ride.id)
        out.append(RideSearchResult(ride=ride, from_km=fk, to_km=tk, on_the_way=ow, part_of_route=shared is not None, shared_km=shared, share_cost_per_seat=cost, cost_basis=basis,
                                    my_request_id=req["id"] if req else None, my_request_status=req["status"] if req else None, passengers=riders[ride.id]))
    # Close rides first, then those from a nearby taluka, then rides covering only part of the route.
    out.sort(key=lambda r: (r.part_of_route, max(r.from_km, r.to_km) > NEAR_KM, r.ride.departure_at, r.from_km + r.to_km))
    return out


@router.get("/{ride_id}/public", response_model=PublicRide)
async def public_ride(ride_id: str):
    """Shareable link preview (no sign-in). Women-only rides reveal no traveller name."""
    r = await get_ride_or_404(ride_id)
    if r.status in ("cancelled", "completed") or r.departure_at < not_started() or (r.visible_from and r.visible_from > utcnow()):
        raise HTTPException(status_code=404, detail="Ride not found")
    s = (await rating_summaries([r.owner_id])).get(r.owner_id)
    fare = {
        "own_car": f"Fuel {r.currency} {r.fuel_cost_per_km or 0:g}/km",
        "will_book": f"Est. fare ~{r.currency} {r.estimated_fare or 0:,.0f}",
        "booked": f"Booked fare {r.currency} {r.booked_fare or 0:,.0f}",
        "join": "Will share the fare",
    }[r.participation]
    if r.seat_price is not None:
        fare = f"{r.currency} {r.seat_price:,.0f} per seat"
    return PublicRide(
        id=r.id, owner_name=r.owner_name.split(" ")[0], participation=r.participation, mode=r.mode,
        pickup_label=r.pickup.label, destination_label=r.destination.label, departure_at=r.departure_at,
        seats_available=r.seats_available, seats_total=r.seats_total, fare_label=fare, women_only=r.women_only,
        status=r.status, vehicle_type=r.vehicle_type, owner_rating=s[0] if s else None, owner_rating_count=s[1] if s else 0,
    )


@router.get("/{ride_id}", response_model=Ride)
async def get_ride(ride_id: str, user: dict = Depends(require_user)):
    r = await get_ride_or_404(ride_id)
    if r.owner_id != user["user_id"] and (r.status in ("cancelled", "completed") or r.departure_at < not_started()):
        raise HTTPException(status_code=404, detail="Ride not found")
    if r.women_only and r.owner_id != user["user_id"] and await gender_of(user["user_id"]) != "female":
        raise HTTPException(status_code=404, detail="Ride not found")
    return (await with_ratings([r]))[0]


@router.post("/{ride_id}/report", status_code=204)
async def report_ride(ride_id: str, body: RideReport, user: dict = Depends(require_user)):
    """Report a published ride before joining it. Reporting again replaces your first report."""
    uid = user["user_id"]
    ride = await get_ride(ride_id, user)
    if ride.owner_id == uid:
        raise HTTPException(status_code=409, detail="This is your own ride")
    reason = body.reason.strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Tell us what is wrong")
    saved = await db.reports.update_one(
        {"reporter_id": uid, "ride_id": ride_id},
        {"$set": {"reported_id": ride.owner_id, "reported_name": ride.owner_name, "reason": reason, "created_at": utcnow()}}, upsert=True)
    if saved.matched_count:
        return
    for admin in await db.users.find({"is_admin": True}, {"_id": 0, "user_id": 1}).to_list(5):
        await notify(admin["user_id"], "request", f"A ride by {ride.owner_name} was reported", reason[:120], f"/ride/{ride_id}")


def _ride_connections(ride_id: str, statuses: list[str]) -> dict:
    return {"$or": [{"from_ride.id": ride_id}, {"to_ride.id": ride_id}], "status": {"$in": statuses}}


async def _cancel_connections(ride: Ride, user_id: str, deleted: bool = False) -> None:
    """Cancel every open request on this ride, give seats back and tell the other traveller."""
    query = _ride_connections(ride.id, OPEN_STATUSES)
    for oc in await db.connections.find(query, {"_id": 0}).to_list(200):
        if oc["status"] == "confirmed":
            await release(oc)  # give back seats on the other ride
        other_id = oc["host_id"] if oc["requester_id"] == user_id else oc["requester_id"]
        # A deleted ride's request page is gone, so link to the list instead.
        link = "/requests" if deleted else f"/requests/{oc['id']}"
        await notify(other_id, "cancelled", f"{ride.owner_name} cancelled their ride", "Your shared journey was cancelled.", link)
    confirmed = await db.connections.find({**query, "status": "confirmed"}, {"_id": 0, "vehicle_ride_id": 1}).to_list(200)
    await db.connections.update_many(query, {"$set": {"status": "cancelled", "updated_at": utcnow()}})
    for vehicle in {c.get("vehicle_ride_id") for c in confirmed} - {None, ride.id}:
        await resplit(vehicle)


async def _complete_connections(ride: Ride, user_id: str) -> None:
    """Tell confirmed travellers the ride is over and close requests that never got confirmed."""
    confirmed = await db.connections.find(_ride_connections(ride.id, ["confirmed"]), {"_id": 0}).to_list(200)
    for oc in confirmed:
        other_id = oc["host_id"] if oc["requester_id"] == user_id else oc["requester_id"]
        await notify(other_id, "completed", f"{ride.owner_name} marked the ride completed", "Open the journey to rate your co-traveller.", f"/requests/{oc['id']}")
        # When the vehicle's ride is over, the passenger's is too, so they are free for the next one.
        if (oc.get("vehicle_ride_id") or oc["to_ride"]["id"]) == ride.id:
            passenger = oc["from_ride"]["id"] if oc["to_ride"]["id"] == ride.id else oc["to_ride"]["id"]
            await db.rides.update_one({"id": passenger, "status": {"$in": ["active", "full"]}}, {"$set": {"status": "completed"}})
    await db.connections.update_many(
        _ride_connections(ride.id, ["pending", "accepted"]), {"$set": {"status": "cancelled", "updated_at": utcnow()}}
    )


@router.delete("/{ride_id}", status_code=204)
async def delete_ride(ride_id: str, user: dict = Depends(require_user)):
    """Soft delete: the document stays, but no endpoint shows it again."""
    ride = await get_ride_or_404(ride_id)
    if ride.owner_id != user["user_id"]:
        raise HTTPException(status_code=404, detail="Ride not found")
    update: dict = {"deleted_at": utcnow()}
    if ride.status in ("active", "full"):
        await _cancel_connections(ride, user["user_id"], deleted=True)
        update["status"] = "cancelled"
    await db.rides.update_one({"id": ride_id}, {"$set": update})


@router.patch("/{ride_id}", response_model=Ride)
async def update_ride(ride_id: str, body: RideUpdate, user: dict = Depends(require_user)):
    ride = await get_ride_or_404(ride_id)
    if ride.owner_id != user["user_id"]:
        raise HTTPException(status_code=404, detail="Ride not found")
    update: dict = {}
    if body.preferences is not None:
        update["preferences"] = body.preferences.model_dump()
    if body.status is not None:
        if ride.status in ("cancelled", "completed"):
            raise HTTPException(status_code=409, detail=f"Ride is already {ride.status}")
        update["status"] = body.status
    if body.status == "cancelled":
        await _cancel_connections(ride, user["user_id"])
    elif body.status == "completed":
        await _complete_connections(ride, user["user_id"])
    if update:
        await db.rides.update_one({"id": ride_id}, {"$set": update})
    return await get_ride_or_404(ride_id)


@router.post("/{ride_id}/booked", response_model=Ride)
async def mark_booked(ride_id: str, body: MarkBooked, user: dict = Depends(require_user)):
    """A planner booked the cab: switch from 'planned' to 'booked' with the real fare."""
    ride = await get_ride_or_404(ride_id)
    if ride.owner_id != user["user_id"]:
        raise HTTPException(status_code=404, detail="Ride not found")
    if ride.participation != "will_book":
        raise HTTPException(status_code=409, detail="Only a planned cab can be marked as booked")
    if body.mode not in ("ola", "uber", "rapido", "other"):
        raise HTTPException(status_code=422, detail="Choose which cab you booked")
    await db.rides.update_one(
        {"id": ride_id},
        {"$set": {"participation": "booked", "mode": body.mode, "booked_fare": body.booked_fare}},
    )
    await db.connections.update_many(
        {"to_ride.id": ride_id}, {"$set": {"to_ride.participation": "booked", "to_ride.mode": body.mode, "to_ride.booked_fare": body.booked_fare}}
    )
    await db.connections.update_many(
        {"from_ride.id": ride_id}, {"$set": {"from_ride.participation": "booked", "from_ride.mode": body.mode, "from_ride.booked_fare": body.booked_fare}}
    )
    # Recalculate every agreed estimate on this vehicle with the real booked fare.
    est = await db.connections.find(
        {"vehicle_ride_id": ride_id, "status": {"$in": ["accepted", "confirmed"]}, "fare_proposal.input.fare_is_estimate": True}, {"_id": 0}
    ).to_list(50)
    for ec in est:
        old = ec["fare_proposal"]
        inp = FareInput(**{**old["input"], "mode": body.mode, "booked_fare": body.booked_fare, "fare_is_estimate": False})
        await db.connections.update_one({"id": ec["id"]}, {"$set": {
            "fare_proposal.input": inp.model_dump(), "fare_proposal.result": calculate(inp).model_dump(),
            "fare_proposal.previous_total": old["result"]["total"], "fare_proposal.auto_updated": True, "updated_at": utcnow(),
        }})
    partners = await db.connections.find(
        {"$or": [{"from_ride.id": ride_id}, {"to_ride.id": ride_id}], "status": {"$in": OPEN_STATUSES}},
        {"_id": 0, "id": 1, "host_id": 1, "requester_id": 1},
    ).to_list(50)
    for pc in partners:
        other_id = pc["host_id"] if pc["requester_id"] == user["user_id"] else pc["requester_id"]
        await notify(other_id, "confirmed", f"{ride.owner_name} booked the cab", f"Booked fare: {ride.currency} {body.booked_fare:,.0f}", f"/requests/{pc['id']}")
    return await get_ride_or_404(ride_id)


@router.get("/{ride_id}/matches", response_model=list[Match])
async def ride_matches(
    ride_id: str,
    dest_radius_m: Optional[int] = Query(default=None, ge=100, le=20000),
    pickup_radius_m: Optional[int] = Query(default=None, ge=100, le=20000),
    max_detour_km: Optional[float] = Query(default=None, ge=0, le=50),
    time_window_min: Optional[int] = Query(default=None, ge=10, le=720),
    user: dict = Depends(require_user),
):
    mine = await get_ride_or_404(ride_id)
    if mine.owner_id != user["user_id"]:
        raise HTTPException(status_code=404, detail="Ride not found")

    p = mine.preferences
    prefs = RidePreferences(
        dest_radius_m=dest_radius_m if dest_radius_m is not None else p.dest_radius_m,
        pickup_radius_m=pickup_radius_m if pickup_radius_m is not None else p.pickup_radius_m,
        max_detour_km=max_detour_km if max_detour_km is not None else p.max_detour_km,
        time_window_min=time_window_min if time_window_min is not None else p.time_window_min,
    )
    window = timedelta(minutes=prefs.time_window_min)
    earliest = max(mine.departure_at - window, not_started())
    await release_due_rides()
    query = radius_query(mine, prefs, user["user_id"], earliest, mine.departure_at + window)
    query["visible_from"] = {"$not": {"$gt": utcnow()}}
    docs = await db.rides.find(query, {"_id": 0}).limit(300).to_list(300)

    # Existing connections between my ride and candidates (either direction).
    conns = await db.connections.find(
        {"$or": [{"from_ride.id": ride_id}, {"to_ride.id": ride_id}], "status": {"$in": OPEN_STATUSES}},
        {"_id": 0, "id": 1, "status": 1, "from_ride.id": 1, "to_ride.id": 1},
    ).to_list(500)
    by_other = {}
    for c in conns:
        other = c["to_ride"]["id"] if c["from_ride"]["id"] == ride_id else c["from_ride"]["id"]
        by_other[other] = c

    matches: list[Match] = []
    for d in docs:
        theirs = Ride(**d)
        bd, ok = breakdown(mine, theirs, prefs)
        if not ok:
            continue
        c = by_other.get(theirs.id)
        matches.append(
            Match(
                ride=theirs,
                breakdown=bd,
                connection_id=c["id"] if c else None,
                connection_status=c["status"] if c else None,
            )
        )
    matches.sort(key=lambda m: m.breakdown.score, reverse=True)
    await with_ratings([m.ride for m in matches])
    return matches
