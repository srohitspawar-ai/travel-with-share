"""Ride start code, share-my-trip link, partner card, report/block and web alerts."""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from clerk_auth import require_user
from company.access import tell_who_can
from lib.blocks import cancel_parcels_between
from lib.busy import drop_auto_ride
from lib.db import db
from lib.geo import haversine_km
from lib.notify import notify
from lib.profiles import rating_summaries
from lib.seats import change_status, release
from lib.webpush import allowed_endpoint, keys
from models.rides import Connection, GeoPoint, as_utc, utcnow
from routers.connections import _get_for_participant, _other, _still_on
from routers.rides import OPEN_STATUSES, _complete_connections, _ride_connections, get_ride_or_404

router = APIRouter(tags=["safety"])

CODE_TRIES = 5
CODE_LOCK = timedelta(minutes=10)
PHOTO_HOST = "https://img.clerk.com/"


def _driver_and_rider(c: Connection) -> tuple[str, str]:
    if (c.vehicle_ride_id or c.to_ride.id) == c.to_ride.id:
        return c.host_id, c.requester_id
    return c.requester_id, c.host_id


async def _confirmed(conn_id: str, user_id: str) -> Connection:
    c = await _get_for_participant(conn_id, user_id)
    if c.status != "confirmed":
        raise HTTPException(status_code=409, detail="This is available once the ride is confirmed")
    return c


# --- Ride start code (every confirmed ride: own vehicle, cab or auto) ---
class StartState(BaseModel):
    role: str  # "rider" sees the code, "driver" types it
    code: str | None = None
    started: bool = False


class StartCode(BaseModel):
    code: str = Field(min_length=4, max_length=4)


async def _code_doc(conn_id: str) -> dict:
    await db.ride_codes.update_one(
        {"connection_id": conn_id},
        {"$setOnInsert": {"connection_id": conn_id, "code": f"{secrets.randbelow(10000):04d}", "tries": 0, "started_at": None, "locked_until": None}},
        upsert=True,
    )
    return await db.ride_codes.find_one({"connection_id": conn_id}, {"_id": 0})


@router.get("/connections/{conn_id}/start", response_model=StartState)
async def start_state(conn_id: str, user: dict = Depends(require_user)):
    c = await _confirmed(conn_id, user["user_id"])
    doc = await _code_doc(conn_id)
    rider = _driver_and_rider(c)[1] == user["user_id"]
    return StartState(role="rider" if rider else "driver", code=doc["code"] if rider else None, started=bool(doc["started_at"]))


@router.post("/connections/{conn_id}/start", response_model=StartState)
async def start_ride(conn_id: str, body: StartCode, user: dict = Depends(require_user)):
    c = await _confirmed(conn_id, user["user_id"])
    driver, rider = _driver_and_rider(c)
    if user["user_id"] != driver:
        raise HTTPException(status_code=403, detail="Only the ride owner enters the code")
    doc = await _code_doc(conn_id)
    if doc["started_at"]:
        return StartState(role="driver", started=True)
    if doc["locked_until"] and as_utc(doc["locked_until"]) > utcnow():
        raise HTTPException(status_code=429, detail="Too many wrong codes — try again in 10 minutes")
    if not secrets.compare_digest(doc["code"].encode(), body.code.encode()):
        tries = doc["tries"] + 1
        lock = utcnow() + CODE_LOCK if tries >= CODE_TRIES else None
        await db.ride_codes.update_one({"connection_id": conn_id}, {"$set": {"tries": 0 if lock else tries, "locked_until": lock}})
        raise HTTPException(status_code=400, detail="That code does not match. Check it with your rider.")
    await db.ride_codes.update_one({"connection_id": conn_id}, {"$set": {"started_at": utcnow()}})
    await notify(rider, "confirmed", "Your ride has started", "The start code was accepted.", f"/requests/{conn_id}")
    return StartState(role="driver", started=True)


# --- Share my trip ---
class TripLink(BaseModel):
    token: str


class TripView(BaseModel):
    name: str
    partner_name: str
    vehicle: str | None
    start_label: str
    destination_label: str
    start: dict
    destination: dict
    route: list[list[float]]
    position: dict | None


@router.post("/connections/{conn_id}/share", response_model=TripLink)
async def share_trip(conn_id: str, user: dict = Depends(require_user)):
    _still_on(await _confirmed(conn_id, user["user_id"]))
    key = {"connection_id": conn_id, "user_id": user["user_id"]}
    await db.trip_shares.update_one(key, {"$setOnInsert": {**key, "token": secrets.token_urlsafe(18), "created_at": utcnow()}}, upsert=True)
    return TripLink(token=(await db.trip_shares.find_one(key, {"_id": 0}))["token"])


@router.get("/track/{token}", response_model=TripView)
async def view_trip(token: str):
    """Public on purpose: family open this without an account. The link ends with the ride."""
    ended = HTTPException(status_code=404, detail="This trip has ended or the link is not valid")
    share = await db.trip_shares.find_one({"token": token}, {"_id": 0})
    if not share:
        raise ended
    doc = await db.connections.find_one({"id": share["connection_id"], "status": "confirmed"}, {"_id": 0})
    if not doc:
        raise ended
    c = Connection(**doc)
    host = await get_ride_or_404(c.to_ride.id)
    other = await get_ride_or_404(c.from_ride.id)
    if {host.status, other.status} & {"completed", "cancelled"}:
        raise ended
    mine = share["user_id"] == c.host_id
    name, partner = (c.host_name, c.requester_name) if mine else (c.requester_name, c.host_name)
    vehicle = await db.rides.find_one({"id": c.vehicle_ride_id or c.to_ride.id}, {"_id": 0, "vehicle_number": 1, "vehicle_note": 1})
    pos = await db.live_locations.find_one({"connection_id": c.id, "user_id": share["user_id"]}, {"_id": 0})
    if pos and as_utc(pos["updated_at"]) < utcnow() - timedelta(minutes=2):
        pos = None
    return TripView(
        name=name.split(" ")[0],
        partner_name=partner.split(" ")[0],
        vehicle=" · ".join(v for v in ((vehicle or {}).get("vehicle_number"), (vehicle or {}).get("vehicle_note")) if v) or None,
        start_label=host.pickup.label,
        destination_label=host.destination.label,
        start=host.pickup.point.model_dump(),
        destination=host.destination.point.model_dump(),
        route=[list(p) for p in host.route.geometry],
        position={"lat": pos["lat"], "lng": pos["lng"], "accuracy": pos.get("accuracy")} if pos else None,
    )


# --- Who am I travelling with ---
class Partner(BaseModel):
    user_id: str
    name: str
    photo_url: str | None = None
    vehicle_number: str | None = None
    rating: float | None = None
    rating_count: int = 0


class Photo(BaseModel):
    url: str = Field(max_length=500)


@router.put("/me/photo", status_code=204)
async def save_photo(body: Photo, user: dict = Depends(require_user)):
    if not body.url.startswith(PHOTO_HOST):
        raise HTTPException(status_code=422, detail="Unsupported photo address")
    uid = user["user_id"]
    await db.profiles.update_one({"user_id": uid}, {"$set": {"user_id": uid, "photo_url": body.url}}, upsert=True)


@router.get("/connections/{conn_id}/partner", response_model=Partner)
async def partner(conn_id: str, user: dict = Depends(require_user)):
    c = await _confirmed(conn_id, user["user_id"])
    _still_on(c)
    other_id = c.requester_id if user["user_id"] == c.host_id else c.host_id
    name = c.requester_name if other_id == c.requester_id else c.host_name
    profile = await db.profiles.find_one({"user_id": other_id}, {"_id": 0}) or {}
    vehicle_number = None
    if other_id == _driver_and_rider(c)[0]:
        ride = await db.rides.find_one({"id": c.vehicle_ride_id or c.to_ride.id}, {"_id": 0, "vehicle_number": 1})
        vehicle_number = (ride or {}).get("vehicle_number")
    rating = (await rating_summaries([other_id])).get(other_id)
    return Partner(user_id=other_id, name=name, photo_url=profile.get("photo_url"), vehicle_number=vehicle_number,
                   rating=rating[0] if rating else None, rating_count=rating[1] if rating else 0)


# --- Report and block ---
class Report(BaseModel):
    reason: str = Field(default="", max_length=500)
    block: bool = False


class Blocked(BaseModel):
    id: str
    name: str


@router.post("/connections/{conn_id}/report", status_code=204)
async def report(conn_id: str, body: Report, user: dict = Depends(require_user)):
    uid = user["user_id"]
    c = await _get_for_participant(conn_id, uid)
    other_id, my_name = _other(c, uid)
    other_name = c.requester_name if other_id == c.requester_id else c.host_name
    reason = body.reason.strip()
    if not body.block and not reason:
        raise HTTPException(status_code=422, detail="Tell us what happened")
    await db.reports.insert_one({"reporter_id": uid, "reported_id": other_id, "reported_name": other_name,
                                 "connection_id": conn_id, "reason": reason, "blocked": body.block, "created_at": utcnow()})
    if reason:
        await tell_who_can("support:view", f"{other_name} was reported on a shared ride", reason, "/admin/reports")
    if not body.block:
        return
    await block_user(uid, other_id, other_name)


async def block_user(uid: str, other_id: str, other_name: str) -> None:
    """Block both ways and end anything still open between the two, rides and parcels."""
    await db.blocks.update_one(
        {"user_id": uid, "blocked_id": other_id},
        {"$setOnInsert": {"id": secrets.token_urlsafe(9), "user_id": uid, "blocked_id": other_id, "name": other_name, "created_at": utcnow()}},
        upsert=True,
    )
    await cancel_parcels_between(uid, other_id)
    pair = {"$or": [{"host_id": uid, "requester_id": other_id}, {"host_id": other_id, "requester_id": uid}], "status": {"$in": OPEN_STATUSES}}
    for d in await db.connections.find(pair, {"_id": 0}).to_list(50):
        d = await change_status(d["id"], OPEN_STATUSES, {"status": "cancelled"})
        if not d:
            continue
        if d["status"] == "confirmed":
            await release(d)
        await drop_auto_ride(d["from_ride"]["id"])
        await db.live_locations.delete_many({"connection_id": d["id"]})
        # No name or reason: the other person is only told the ride is off.
        await notify(other_id, "cancelled", "A shared ride was cancelled", "That request is no longer active.", f"/requests/{d['id']}")


@router.get("/me/blocks", response_model=list[Blocked])
async def my_blocks(user: dict = Depends(require_user)):
    rows = await db.blocks.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(200)
    return [Blocked(id=r["id"], name=r["name"]) for r in rows]


@router.delete("/me/blocks/{block_id}", status_code=204)
async def unblock(block_id: str, user: dict = Depends(require_user)):
    await db.blocks.delete_one({"id": block_id, "user_id": user["user_id"]})


# --- Website alerts ---
class WebSubscription(BaseModel):
    endpoint: str = Field(max_length=1000)


@router.get("/push/web-key")
async def web_key(_user: dict = Depends(require_user)) -> dict:
    return {"key": (await keys())[1]}


@router.post("/push/web-subscribe", status_code=204)
async def web_subscribe(body: WebSubscription, user: dict = Depends(require_user)):
    if not allowed_endpoint(body.endpoint):
        raise HTTPException(status_code=422, detail="This browser's alert service is not supported")
    await db.web_push.update_one(
        {"endpoint": body.endpoint},
        {"$set": {"endpoint": body.endpoint, "user_id": user["user_id"], "updated_at": utcnow()}},
        upsert=True,
    )


# --- End ride (ride owner or joiner, on reaching) ---
@router.post("/connections/{conn_id}/complete", status_code=204)
async def end_ride(conn_id: str, user: dict = Depends(require_user)):
    uid = user["user_id"]
    c = await _confirmed(conn_id, uid)
    if not (await _code_doc(conn_id))["started_at"]:
        raise HTTPException(status_code=409, detail="Start the ride with the code first")
    await _finish(c, uid)


ARRIVE_KM = 0.2


async def end_if_arrived(c: Connection, uid: str, point: GeoPoint, accuracy: float | None) -> bool:
    """Ends the ride by itself when someone's phone reaches their own drop place after the pickup."""
    if c.status != "confirmed" or (accuracy is not None and accuracy > 100):
        return False
    code = await db.ride_codes.find_one({"connection_id": c.id}, {"_id": 0, "started_at": 1})
    if not code or not code["started_at"] or utcnow() - as_utc(code["started_at"]) < timedelta(minutes=1):
        return False
    vehicle_id = c.vehicle_ride_id or c.to_ride.id
    passenger_id = c.from_ride.id if vehicle_id == c.to_ride.id else c.to_ride.id
    ride = await get_ride_or_404(vehicle_id if uid == _driver_and_rider(c)[0] else passenger_id)
    # On a very short trip the pickup is already "near" the drop, so those are never ended here.
    here = (point.lng, point.lat)
    drop, pickup = ride.destination.point, ride.pickup.point
    if haversine_km(here, (drop.lng, drop.lat)) > ARRIVE_KM or haversine_km(here, (pickup.lng, pickup.lat)) <= ARRIVE_KM:
        return False
    await _finish(c, uid)
    return True


async def _finish(c: Connection, uid: str) -> None:
    conn_id = c.id
    driver, _ = _driver_and_rider(c)
    vehicle_id = c.vehicle_ride_id or c.to_ride.id
    passenger_id = c.from_ride.id if vehicle_id == c.to_ride.id else c.to_ride.id
    vehicle = await get_ride_or_404(vehicle_id)
    live = {"$in": ["active", "full"]}

    if uid == driver:
        done = await db.rides.update_one({"id": vehicle_id, "status": live}, {"$set": {"status": "completed"}})
        if done.modified_count:
            await _complete_connections(vehicle, uid)
        return

    done = await db.rides.update_one({"id": passenger_id, "status": live}, {"$set": {"status": "completed"}})
    if not done.modified_count:
        return
    who = c.requester_name if uid == c.requester_id else c.host_name
    await notify(driver, "completed", f"{who} ended the ride", "Open the journey to rate your co-traveller.", f"/requests/{conn_id}")
    # Close the owner's ride too, unless another rider is still travelling.
    others = await db.connections.find({**_ride_connections(vehicle_id, ["confirmed"]), "id": {"$ne": conn_id}}, {"_id": 0}).to_list(50)
    ids = [o["from_ride"]["id"] if o["to_ride"]["id"] == vehicle_id else o["to_ride"]["id"] for o in others]
    if ids and await db.rides.find_one({"id": {"$in": ids}, "status": live}, {"_id": 0, "id": 1}):
        return
    await db.rides.update_one({"id": vehicle_id, "status": live}, {"$set": {"status": "completed"}})
    await db.connections.update_many(
        _ride_connections(vehicle_id, ["pending", "accepted"]), {"$set": {"status": "cancelled", "updated_at": utcnow()}}
    )
