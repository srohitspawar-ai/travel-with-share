"""Send a parcel with a goods carrier who has spare space.

The app never handles money: the sender pays the carrier directly. A carrier can publish
right after registering; the sender checks the vehicle before asking and the documents before pickup.
Whoever may check documents (company/access.py) can add a Verified badge or refuse a carrier.
"""

import logging
import re
import secrets
import uuid
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from clerk_auth import require_user
from lib.blocks import blocked_ids
from lib.chat import ChatState, links, read_chat, say
from lib.db import db
from lib.geo import haversine_km, nearest, resample
from company.access import access_of, can, tell_who_can
from lib.admin import log, name_of
from lib.oldphotos import remove_old_photos
from lib.notify import notify
from lib.osm import road_route
from lib.profiles import rating_summaries
from lib.traffic import drive_minutes
from models.goods import (
    PHOTO_PREFIX, CarrierApply, Carrier, CarrierDocs, CodeAndPhoto, Decision, DocumentCheck, GoodsMe, Parcel,
    ParcelContacts, ParcelCreate, ParcelPhotos, ParcelSummary, Position, PriceOffer, Reason, RoutePlaces, Trip, TripCreate, VehicleCheck,
)
from models.profile import Rating, RatingCreate
from models.rides import ChatMessage, ChatMessageCreate, as_utc, utcnow
from routers.safety import block_user

router = APIRouter(prefix="/goods", tags=["goods"])
logger = logging.getLogger(__name__)

CODE_TRIES = 5
# Photos are about half a megabyte each: read them only where they are shown.
NO_PHOTOS = {"_id": 0, "photo": 0, "pickup_photo": 0, "delivery_photo": 0}
NO_DOCS = {"_id": 0, "vehicle_photo": 0, "licence_photo": 0, "rc_photo": 0}
CODE_LOCK = timedelta(minutes=10)
# How far off the carrier's road a pickup or drop may be.
ON_ROUTE_KM = 10
END_TOWN_KM = 25
# A drop this close to the trip's destination is the end of the trip.
AT_END_KM = 3


def _on_route(trip: dict, start: dict, end: dict) -> bool:
    """True when the pickup and drop both lie along the trip's road, in the direction of travel."""
    return _route_gap(trip, start, end) is None


def _route_gap(trip: dict, start: dict, end: dict) -> Optional[str]:
    """None when it matches, else why not (for the log: distances only, never places)."""
    ends = [(trip[k]["point"]["lng"], trip[k]["point"]["lat"]) for k in ("pickup", "destination")]
    line = [ends[0], *resample([tuple(c) for c in trip.get("route") or ends], 200), ends[1]]
    # On a long trip "Pune" may mean either side of the city, so the two end towns get more room.
    end_km = max(ON_ROUTE_KM, min(END_TOWN_KM, haversine_km(*ends) * 0.2))
    at = []
    for name, point, town, town_index in (("from", start, ends[0], 0), ("to", end, ends[1], len(line) - 1)):
        p = (point["lng"], point["lat"])
        index, distance = nearest(p, line)
        if distance > ON_ROUTE_KM:
            if haversine_km(p, town) > end_km:
                return f"{name} is {distance:.0f} km off the road"
            index = town_index
        at.append(index)
    return None if at[0] < at[1] else "wrong direction"


def _arrived(trip: dict) -> bool:
    """Past the arrival time, with two hours for traffic and loading."""
    minutes = trip.get("duration_min")
    if minutes is None:  # published before the driving time was saved
        a, b = trip["pickup"]["point"], trip["destination"]["point"]
        minutes = haversine_km((a["lng"], a["lat"]), (b["lng"], b["lat"])) * 1.3 / 40 * 60
    return as_utc(trip["departure_at"]) + timedelta(minutes=minutes, hours=2) < utcnow()


async def _loaded_trips(uid: str) -> set[str]:
    """Trips with a parcel accepted or on board: never over while that lasts."""
    return set(await db.parcels.distinct("trip_id", {"carrier_id": uid, "status": {"$in": ["accepted", "picked"]}}))


async def _end_trip(trip_id: str) -> None:
    ended = await db.goods_trips.update_one({"id": trip_id, "status": "open"}, {"$set": {"status": "completed"}})
    if not ended.modified_count:
        return
    for p in await db.parcels.find({"trip_id": trip_id, "status": "requested"}, {"_id": 0, "id": 1, "sender_id": 1, "what": 1}).to_list(100):
        await db.parcels.update_one({"id": p["id"], "status": "requested"}, {"$set": {"status": "cancelled"}})
        await notify(p["sender_id"], "cancelled", "This goods trip has ended", p["what"], f"/goods/parcels/{p['id']}")


async def _end_delivered(uid: str) -> None:
    """A parcel delivered at the trip's own destination means the vehicle has arrived.
    After a delivery partway the trip stays open: the vehicle is still going on."""
    loaded = await _loaded_trips(uid)
    for t in await db.goods_trips.find({"carrier_id": uid, "status": "open"}, {"_id": 0, "id": 1, "destination": 1}).to_list(50):
        if t["id"] in loaded:
            continue
        end = (t["destination"]["point"]["lng"], t["destination"]["point"]["lat"])
        for p in await db.parcels.find({"trip_id": t["id"], "status": "delivered"}, {"_id": 0, "drop_point": 1}).to_list(100):
            drop = p.get("drop_point")
            if not drop or haversine_km((drop["lng"], drop["lat"]), end) <= AT_END_KM:
                await _end_trip(t["id"])
                break


async def _active_trips(uid: str) -> list[dict]:
    await _drop_missed(uid)
    await _end_delivered(uid)
    loaded = await _loaded_trips(uid)
    docs = await db.goods_trips.find({"carrier_id": uid, "status": "open"}, {"_id": 0, "route": 0}).to_list(50)
    return [d for d in docs if d["id"] in loaded or not _arrived(d)]


async def _drop_missed(uid: str) -> None:
    """Requests nobody answered, and accepted parcels never handed over, end once the trip is well past."""
    now = utcnow()
    await db.parcels.update_many(
        {"$and": [{"$or": [{"sender_id": uid}, {"carrier_id": uid}]},
                  {"$or": [{"status": "requested", "departure_at": {"$lt": now - timedelta(hours=3)}},
                           {"status": "accepted", "departure_at": {"$lt": now - timedelta(hours=24)}}]}]},
        {"$set": {"status": "cancelled"}},
    )


def _photo(value: str) -> str:
    if not value.startswith(PHOTO_PREFIX):
        raise HTTPException(status_code=422, detail="Please upload a photo")
    return value


def _new_code() -> str:
    return f"{secrets.randbelow(10000):04d}"


_admin = can("truck_documents:view")


# --- Carrier documents ---
@router.get("/me", response_model=GoodsMe)
async def me(user: dict = Depends(require_user)):
    uid = user["user_id"]
    doc = await db.goods_carriers.find_one({"user_id": uid}, NO_DOCS)
    return GoodsMe(is_admin=bool((a := await access_of(uid)) and "truck_documents:view" in a.permissions), carrier=Carrier(**doc) if doc else None)


@router.post("/carrier", response_model=Carrier)
async def apply(body: CarrierApply, user: dict = Depends(require_user)):
    uid = user["user_id"]
    if not body.declared:
        raise HTTPException(status_code=422, detail="Confirm that your vehicle papers are valid")
    for p in (body.vehicle_photo, body.licence_photo, body.rc_photo):
        _photo(p)
    if not body.share_docs:
        raise HTTPException(status_code=422, detail="Senders must be able to check your documents")
    if await db.parcels.find_one({"carrier_id": uid, "status": {"$in": ["accepted", "picked"]}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Deliver the parcels you accepted before changing your documents")
    before = await db.goods_carriers.find_one({"user_id": uid}, NO_DOCS) or {}
    doc = {**body.model_dump(exclude={"declared"}), "vehicle_number": body.vehicle_number.strip().upper(),
           "user_id": uid, "status": "pending", "note": None, "updated_at": utcnow(),
           "needs_approval": before.get("status") == "rejected" or before.get("needs_approval", False)}
    await db.goods_carriers.update_one({"user_id": uid}, {"$set": doc}, upsert=True)
    await tell_who_can("truck_documents:view", "A new goods carrier: check the documents", body.vehicle_number, "/admin/documents")
    return Carrier(**doc)


@router.get("/carrier/documents", response_model=CarrierDocs)
async def my_documents(user: dict = Depends(require_user)):
    """A carrier's own saved documents, so they never have to upload them twice."""
    doc = await db.goods_carriers.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Register your vehicle first")
    return CarrierDocs(**doc)


@router.post("/carrier/share", status_code=204)
async def share_documents(user: dict = Depends(require_user)):
    """For carriers who registered when only the admin saw documents: nothing is shown until they agree."""
    res = await db.goods_carriers.update_one({"user_id": user["user_id"]}, {"$set": {"share_docs": True}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Register your vehicle first")


@router.get("/admin/carriers", response_model=list[CarrierDocs])
async def waiting(_user: dict = Depends(_admin)):
    docs = await db.goods_carriers.find({"status": "pending"}, {"_id": 0}).to_list(20)
    return [CarrierDocs(**d) for d in docs]


@router.post("/admin/carriers/{user_id}", status_code=204)
async def decide(user_id: str, body: Decision, user: dict = Depends(can("truck_documents:approve"))):
    if not body.approve and len(body.note.strip()) < 3:
        raise HTTPException(status_code=422, detail="Write a short reason. The truck owner will read it.")
    status = "approved" if body.approve else "rejected"
    # Two checkers may have the page open: an approval never undoes a refusal somebody made meanwhile.
    before = "pending" if body.approve else {"$in": ["pending", "approved"]}
    if not await db.goods_carriers.find_one({"user_id": user_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Carrier not found")
    res = await db.goods_carriers.update_one({"user_id": user_id, "status": before}, {"$set": {"status": status, "note": body.note.strip() or None, "needs_approval": not body.approve}})
    if not res.matched_count:
        raise HTTPException(status_code=409, detail="Another team member already decided this")
    await log(user["user_id"], f"{'Approved' if body.approve else 'Refused'} the truck documents of {await name_of(user_id)}{f': {body.note.strip()}' if body.note.strip() else ''}")
    if not body.approve:
        await _call_off_trips(user_id)
    await notify(user_id, "confirmed" if body.approve else "declined",
                 "Your documents are verified" if body.approve else "Your documents were not approved",
                 body.note.strip() or "Open Goods to continue.", "/goods")


async def _call_off_trips(uid: str) -> None:
    """Papers refused: open trips end and the senders are told. A parcel already on board can still be delivered; past trips stay as they were."""
    loaded = await db.parcels.distinct("trip_id", {"carrier_id": uid, "status": "picked"})
    for p in await db.parcels.find({"carrier_id": uid, "status": {"$in": ["requested", "accepted"]}}, {"_id": 0, "id": 1, "sender_id": 1, "what": 1}).to_list(300):
        done = await db.parcels.update_one({"id": p["id"], "status": {"$in": ["requested", "accepted"]}}, {"$set": {"status": "cancelled"}})
        if done.modified_count:
            await notify(p["sender_id"], "cancelled", "This truck cannot take your parcel", f"{p['what']}. Please choose another truck.", f"/goods/parcels/{p['id']}")
    await db.goods_trips.update_many({"carrier_id": uid, "status": "open", "id": {"$in": loaded}}, {"$set": {"free_kg": 0}})
    await db.goods_trips.update_many({"carrier_id": uid, "status": "open", "id": {"$nin": loaded}}, {"$set": {"status": "cancelled"}})


# --- Trips with spare space ---
async def _with_ratings(docs: list[dict]) -> list[Trip]:
    ids = [d["carrier_id"] for d in docs]
    sums = await rating_summaries(ids)
    verified = {c["user_id"] async for c in db.goods_carriers.find({"user_id": {"$in": ids}, "status": "approved"}, {"_id": 0, "user_id": 1})}
    out = []
    for d in docs:
        s = sums.get(d["carrier_id"])
        out.append(Trip(**{**d, "rating": s[0] if s else None, "rating_count": s[1] if s else 0, "verified": d["carrier_id"] in verified}))
    return out


@router.post("/trips", response_model=Trip, status_code=201)
async def publish(body: TripCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    carrier = await db.goods_carriers.find_one({"user_id": uid}, NO_DOCS)
    if not carrier or carrier["status"] == "rejected":
        raise HTTPException(status_code=403, detail="Register your vehicle before you publish")
    if carrier.get("needs_approval") and carrier["status"] != "approved":
        raise HTTPException(status_code=403, detail="Your documents were refused before, so they must be approved first")
    if not carrier.get("share_docs"):
        raise HTTPException(status_code=403, detail="Agree that senders can check your documents first")
    if as_utc(body.departure_at) < utcnow() - timedelta(minutes=15):
        raise HTTPException(status_code=422, detail="Choose a time in the future")
    if await _active_trips(uid):
        raise HTTPException(status_code=409, detail="You already have an active goods trip. Finish or cancel it first.")
    route = await road_route((body.pickup.point.lng, body.pickup.point.lat), (body.destination.point.lng, body.destination.point.lat))
    doc = {**body.model_dump(), "route": route["geometry"], "duration_min": drive_minutes(route["distance_km"], body.departure_at, route["duration_min"]), "id": str(uuid.uuid4()), "carrier_id": uid, "carrier_name": carrier["name"],
           "vehicle_kind": carrier["vehicle_kind"], "free_kg": body.space_kg, "status": "open"}
    await db.goods_trips.insert_one(dict(doc))
    return Trip(**doc, verified=carrier["status"] == "approved")


@router.get("/trips/{trip_id}/vehicle", response_model=VehicleCheck)
async def check_vehicle(trip_id: str, user: dict = Depends(require_user)):
    """Truck photo and number, looked at before asking to send."""
    trip = await db.goods_trips.find_one({"id": trip_id, "status": "open"}, {"_id": 0, "carrier_id": 1})
    if not trip or trip["carrier_id"] in await blocked_ids(user["user_id"]):
        raise HTTPException(status_code=404, detail="This trip is no longer open")
    c = await db.goods_carriers.find_one({"user_id": trip["carrier_id"]}, {"_id": 0, "licence_photo": 0, "rc_photo": 0})
    if not c:
        raise HTTPException(status_code=404, detail="This trip is no longer open")
    return VehicleCheck(carrier_name=c["name"], vehicle_number=c["vehicle_number"], vehicle_photo=c["vehicle_photo"], verified=c["status"] == "approved")


async def _open_docs(uid: str) -> list[dict]:
    hidden = [uid, *await blocked_ids(uid)]
    return await db.goods_trips.find(
        {"status": "open", "carrier_id": {"$nin": hidden}, "free_kg": {"$gt": 0}, "departure_at": {"$gt": utcnow() - timedelta(hours=1)}},
        {"_id": 0},
    ).sort("departure_at", 1).to_list(200)


@router.get("/trips/same-name", response_model=list[RoutePlaces])
async def same_name(
    from_lat: float = Query(ge=-90, le=90),
    from_lng: float = Query(ge=-180, le=180),
    to_lat: float = Query(ge=-90, le=90),
    to_lng: float = Query(ge=-180, le=180),
    from_name: str = Query(min_length=2, max_length=300),
    to_name: str = Query(min_length=2, max_length=300),
    user: dict = Depends(require_user),
):
    """When a search finds nothing: vehicles between places with the same two names that are elsewhere."""
    name = lambda label: label.split(",")[0].strip().casefold()  # noqa: E731
    start, end = {"lat": from_lat, "lng": from_lng}, {"lat": to_lat, "lng": to_lng}
    out: dict = {}
    for d in await _open_docs(user["user_id"]):
        if name(d["pickup"]["label"]) == name(from_name) and name(d["destination"]["label"]) == name(to_name) and not _on_route(d, start, end):
            p = d["destination"]["point"]
            out.setdefault((round(p["lat"], 1), round(p["lng"], 1)), RoutePlaces(pickup=d["pickup"], destination=d["destination"]))
    return list(out.values())[:5]


@router.get("/trips", response_model=list[Trip])
async def open_trips(
    from_lat: Optional[float] = Query(default=None, ge=-90, le=90),
    from_lng: Optional[float] = Query(default=None, ge=-180, le=180),
    to_lat: Optional[float] = Query(default=None, ge=-90, le=90),
    to_lng: Optional[float] = Query(default=None, ge=-180, le=180),
    user: dict = Depends(require_user),
):
    """Vehicles going along the searched route. Without both places nothing is listed."""
    if None in (from_lat, from_lng, to_lat, to_lng):
        return []
    docs = await _open_docs(user["user_id"])
    start, end = {"lat": from_lat, "lng": from_lng}, {"lat": to_lat, "lng": to_lng}
    gaps = [(d, _route_gap(d, start, end)) for d in docs]
    if gaps and all(gap for _, gap in gaps):
        logger.info("Goods search found none of %d open trips: %s", len(gaps), "; ".join(gap for _, gap in gaps[:5]))
    return await _with_ratings([d for d, gap in gaps if gap is None][:50])


@router.get("/trips/mine", response_model=list[Trip])
async def my_trips(all: bool = False, user: dict = Depends(require_user)):
    await _end_delivered(user["user_id"])
    query = {"carrier_id": user["user_id"], "deleted_at": None}
    if not all:
        query["status"] = "open"
    # Last published first: a cancelled trip for tomorrow must not sit above today's. _id grows with time.
    docs = await db.goods_trips.find(query, {"_id": 0, "route": 0}).sort("_id", -1).to_list(20)
    busy = await _loaded_trips(user["user_id"])
    return await _with_ratings([{**d, "over": d["id"] not in busy and _arrived(d)} for d in docs])


@router.post("/trips/{trip_id}/finish", status_code=204)
async def finish_trip(trip_id: str, user: dict = Depends(require_user)):
    """The carrier has arrived, so they can publish the next trip."""
    trip = await db.goods_trips.find_one({"id": trip_id, "carrier_id": user["user_id"], "status": "open"}, {"_id": 0, "departure_at": 1})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    started = await db.parcels.find_one({"trip_id": trip_id, "status": "delivered"}, {"_id": 1})
    if as_utc(trip["departure_at"]) > utcnow() and not started:
        raise HTTPException(status_code=409, detail="This trip has not left yet. You can cancel it instead.")
    if trip_id in await _loaded_trips(user["user_id"]):
        raise HTTPException(status_code=409, detail="Deliver or refuse the parcels you accepted first")
    await _end_trip(trip_id)


@router.delete("/trips/{trip_id}", status_code=204)
async def cancel_trip(trip_id: str, remove: bool = False, user: dict = Depends(require_user)):
    """Cancels the trip for everyone. `remove` also takes it off the carrier's own list."""
    trip = await db.goods_trips.find_one({"id": trip_id, "carrier_id": user["user_id"], "deleted_at": None}, {"_id": 0})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    if await db.parcels.find_one({"trip_id": trip_id, "status": "picked"}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Deliver the parcels you are carrying first")
    await db.goods_trips.update_one({"id": trip_id}, {"$set": {"status": "cancelled", **({"deleted_at": utcnow()} if remove else {})}})
    for p in await db.parcels.find({"trip_id": trip_id, "status": {"$in": ["requested", "accepted"]}}, {"_id": 0}).to_list(100):
        await db.parcels.update_one({"id": p["id"]}, {"$set": {"status": "cancelled"}})
        await notify(p["sender_id"], "cancelled", "The carrier cancelled the trip", p["what"], f"/goods/parcels/{p['id']}")


# --- Parcels ---
@router.post("/trips/{trip_id}/parcels", response_model=ParcelSummary, status_code=201)
async def send_parcel(trip_id: str, body: ParcelCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    trip = await db.goods_trips.find_one({"id": trip_id, "status": "open"}, {"_id": 0})
    if not trip or as_utc(trip["departure_at"]) < utcnow() - timedelta(hours=1):
        raise HTTPException(status_code=404, detail="This trip is no longer open")
    if trip["carrier_id"] == uid:
        raise HTTPException(status_code=400, detail="This is your own trip")
    if trip["carrier_id"] in await blocked_ids(uid):
        raise HTTPException(status_code=403, detail="You can't send with this carrier")
    if not body.nothing_banned:
        raise HTTPException(status_code=422, detail="Confirm that the parcel has no banned items")
    if not body.vehicle_checked:
        raise HTTPException(status_code=422, detail="Check the vehicle photo and number first")
    if body.weight_kg > trip["free_kg"]:
        raise HTTPException(status_code=409, detail=f"Only {trip['free_kg']} kg is free")
    _photo(body.photo)
    # The sender may join or leave partway along the carrier's road.
    start = (body.pickup.model_dump() if body.pickup else trip["pickup"])
    end = (body.drop.model_dump() if body.drop else trip["destination"])
    if not _on_route(trip, start["point"], end["point"]):
        raise HTTPException(status_code=409, detail="Your pickup and drop are not on this vehicle's route")
    if await db.parcels.count_documents({"sender_id": uid, "status": "requested"}) >= 5:
        raise HTTPException(status_code=409, detail="You already have 5 requests waiting")
    doc = {**body.model_dump(exclude={"nothing_banned", "vehicle_checked", "pickup", "drop"}), "id": str(uuid.uuid4()), "trip_id": trip_id, "sender_id": uid,
           "carrier_id": trip["carrier_id"], "carrier_name": trip["carrier_name"], "price": trip["price"], "status": "requested",
           "from_label": start["label"], "to_label": end["label"], "pickup_point": start["point"], "drop_point": end["point"], "departure_at": trip["departure_at"],
           "rated_by": [], "tries": 0, "locked_until": None, "created_at": utcnow()}
    await db.parcels.insert_one(dict(doc))
    await notify(trip["carrier_id"], "request", f"{body.sender_name} wants to send a parcel", f"{body.what} · {body.weight_kg} kg · {start['label'].split(',')[0]} → {end['label'].split(',')[0]}", f"/goods/parcels/{doc['id']}")
    return _summary(doc, uid)


def _summary(d: dict, uid: str) -> ParcelSummary:
    mine = d["sender_id"] == uid
    return ParcelSummary(**{k: d[k] for k in ("id", "trip_id", "what", "weight_kg", "price", "status", "from_label", "to_label", "departure_at")},
                         other_name=d["carrier_name"] if mine else d["sender_name"], mine=mine)


@router.get("/parcels", response_model=list[ParcelSummary])
async def my_parcels(user: dict = Depends(require_user)):
    uid = user["user_id"]
    await _drop_missed(uid)
    await remove_old_photos()
    docs = await db.parcels.find({"$or": [{"sender_id": uid}, {"carrier_id": uid}]}, NO_PHOTOS).sort("created_at", -1).to_list(50)
    return [_summary(d, uid) for d in docs]


async def _parcel(parcel_id: str, uid: str, role: Optional[str] = None) -> dict:
    d = await db.parcels.find_one({"id": parcel_id, "$or": [{"sender_id": uid}, {"carrier_id": uid}]}, NO_PHOTOS)
    if not d or (role and d[f"{role}_id"] != uid):
        raise HTTPException(status_code=404, detail="Parcel not found")
    return d


@router.get("/parcels/{parcel_id}", response_model=Parcel)
async def parcel(parcel_id: str, user: dict = Depends(require_user)):
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    mine = d["sender_id"] == uid
    needs = await _needs(d)
    shared = d["status"] in ("accepted", "picked") and "contacts" not in needs
    trip = await db.goods_trips.find_one({"id": d["trip_id"]}, {"_id": 0, "pickup": 1, "destination": 1})
    carrier = await db.goods_carriers.find_one({"user_id": d["carrier_id"]}, {"_id": 0, "phone": 1, "vehicle_number": 1, "share_docs": 1}) or {}
    check_docs = mine and "documents" in needs
    pos = d.get("position")
    # Once the parcel is on board its last known place stays visible, with its time.
    visible = pos and (d["status"] == "picked" or (d["status"] == "accepted" and as_utc(d["position_at"]) >= utcnow() - timedelta(minutes=2)))
    return Parcel(
        **_summary(d, uid).model_dump(),
        value=d.get("value") or 0, offer=d.get("offer") if not d["price"] else None, needs=needs, chat_open=d["status"] in CHAT_OPEN,
        pickup_point=d.get("pickup_point") or trip["pickup"]["point"], drop_point=d.get("drop_point") or trip["destination"]["point"],
        other_id=d["carrier_id"] if mine else d["sender_id"],
        other_phone=(carrier.get("phone") if mine else d.get("sender_phone")) if shared else None,
        receiver_name=d.get("receiver_name") if mine or d["status"] == "picked" else None,
        receiver_phone=d.get("receiver_phone") if (mine and d["status"] == "accepted") or d["status"] == "picked" else None,
        vehicle_number=carrier.get("vehicle_number") if d["status"] != "requested" else None,
        check_docs=check_docs,
        pickup_code=d.get("pickup_code") if mine and d["status"] == "accepted" and not needs else None,
        delivery_code=d.get("delivery_code") if mine and shared and not needs else None,
        position=Position(**pos) if visible else None,
        position_at=as_utc(d["position_at"]) if visible else None,
        rated=uid in d.get("rated_by", []),
    )


@router.get("/parcels/{parcel_id}/photos", response_model=ParcelPhotos)
async def parcel_photos(parcel_id: str, user: dict = Depends(require_user)):
    """Separate from the parcel itself, which the page reloads every few seconds."""
    uid = user["user_id"]
    d = await db.parcels.find_one({"id": parcel_id, "$or": [{"sender_id": uid}, {"carrier_id": uid}]}, {"_id": 0, "id": 1, "photo": 1, "pickup_photo": 1, "delivery_photo": 1})
    if not d:
        raise HTTPException(status_code=404, detail="Parcel not found")
    return ParcelPhotos(**d)


@router.get("/parcels/{parcel_id}/documents", response_model=DocumentCheck)
async def documents(parcel_id: str, user: dict = Depends(require_user)):
    """Licence and RC: only for the sender, and only while the carrier has their parcel accepted or on board."""
    d = await _parcel(parcel_id, user["user_id"], "sender")
    c = await db.goods_carriers.find_one({"user_id": d["carrier_id"], "share_docs": True}, {"_id": 0})
    if d["status"] not in ("accepted", "picked") or not c:
        raise HTTPException(status_code=404, detail="Documents are not available")
    return DocumentCheck(carrier_name=c["name"], verified=c["status"] == "approved",
                         **{k: c[k] for k in ("vehicle_number", "vehicle_photo", "licence_photo", "rc_photo")})


@router.post("/parcels/{parcel_id}/checked", status_code=204)
async def documents_checked(parcel_id: str, user: dict = Depends(require_user)):
    """The sender looked at the documents and is happy with them: the pickup code appears."""
    await _parcel(parcel_id, user["user_id"], "sender")
    await db.parcels.update_one({"id": parcel_id, "status": "accepted"}, {"$set": {"docs_checked_at": utcnow()}})


# --- Chat, price and contact details ---
CHAT_OPEN = ("requested", "accepted", "picked")


async def _needs(d: dict) -> list[str]:
    """What the sender still has to do before an accepted parcel can be picked up."""
    if d["status"] != "accepted":
        return []
    needs = []
    if not d.get("docs_checked_at") and await db.goods_carriers.find_one({"user_id": d["carrier_id"], "share_docs": True}, {"_id": 1}):
        needs.append("documents")
    if not (d.get("sender_phone") and d.get("receiver_name") and d.get("receiver_phone")):
        needs.append("contacts")
    if not d["price"]:
        needs.append("price")
    return needs


async def _tell_if_ready(parcel_id: str, d: dict) -> None:
    now = await db.parcels.find_one({"id": parcel_id}, NO_PHOTOS)
    if now["status"] == "accepted" and not await _needs(now):
        await notify(d["carrier_id"], "confirmed", "The parcel is ready for pickup", "Open it to call the sender.", f"/goods/parcels/{parcel_id}")


@router.get("/parcels/{parcel_id}/messages", response_model=list[ChatMessage])
async def messages(parcel_id: str, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"])
    if d["status"] not in CHAT_OPEN:
        raise HTTPException(status_code=409, detail="This chat is closed")
    await db.notifications.update_many(
        {"user_id": user["user_id"], "kind": "message", "link": {"$in": links(f"/goods/parcels/{parcel_id}")}, "read": False}, {"$set": {"read": True, "read_at": utcnow()}})
    return [ChatMessage(**m) for m in await db.messages.find({"connection_id": parcel_id}, {"_id": 0}).sort("created_at", 1).to_list(500)]


@router.post("/parcels/{parcel_id}/messages", response_model=ChatMessage, status_code=201)
async def send_message(parcel_id: str, body: ChatMessageCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    mine = d["sender_id"] == uid
    if d["status"] not in CHAT_OPEN:
        raise HTTPException(status_code=409, detail="This chat is closed")
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Message is empty")
    # Only the sender is stopped: telling the carrier "that is the code" would help them guess it.
    joined = re.sub(r"(?<=\d)[ \-.]+(?=\d)", "", text)  # "4 8 2 1" is a code too
    if mine and {d.get("pickup_code"), d.get("delivery_code")} & set(re.findall(r"(?<!\d)\d{4}(?!\d)", f"{text} | {joined}")):
        raise HTTPException(status_code=422, detail="Don't share your codes in chat. Tell the pickup code in person, and send the delivery code only to the receiver.")
    # The alert has no message text: it can show on a locked phone.
    return await say(parcel_id, uid, d["sender_name"] if mine else d["carrier_name"], body, text, d["carrier_id"] if mine else d["sender_id"], f"About: {d['what'][:80]}", f"/goods/parcels/{parcel_id}")


@router.get("/parcels/{parcel_id}/chat", response_model=ChatState)
async def live_chat(parcel_id: str, version: str = Query(default="", max_length=120), peek: bool = False, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"])
    if d["status"] not in CHAT_OPEN:
        raise HTTPException(status_code=409, detail="This chat is closed")
    return await read_chat(parcel_id, user["user_id"], f"/goods/parcels/{parcel_id}", version, peek)


@router.post("/parcels/{parcel_id}/price", status_code=204)
async def offer_price(parcel_id: str, body: PriceOffer, user: dict = Depends(require_user)):
    """The carrier sends the price they settled on in chat. It counts only once the sender agrees."""
    d = await _parcel(parcel_id, user["user_id"], "carrier")
    saved = await db.parcels.update_one({"id": parcel_id, "status": {"$in": ["requested", "accepted"]}, "price": 0}, {"$set": {"offer": body.price}})
    if not saved.matched_count:
        raise HTTPException(status_code=409, detail="The price is already agreed" if d["price"] else "The price can't be changed now")
    await notify(d["sender_id"], "fare", f"Price for your parcel: ₹{body.price:,}", "Open it to agree.", f"/goods/parcels/{parcel_id}")


@router.post("/parcels/{parcel_id}/price/agree", status_code=204)
async def agree_price(parcel_id: str, body: PriceOffer, user: dict = Depends(require_user)):
    """The sender names the price they saw, so a price changed at the same moment is never agreed by mistake."""
    d = await _parcel(parcel_id, user["user_id"], "sender")
    saved = await db.parcels.update_one({"id": parcel_id, "status": {"$in": ["requested", "accepted"]}, "price": 0, "offer": body.price},
                                        {"$set": {"price": body.price, "price_agreed_at": utcnow()}})
    if not saved.modified_count:
        raise HTTPException(status_code=409, detail="The price has changed. Look at it again.")
    await notify(d["carrier_id"], "fare", f"Price agreed: ₹{body.price:,}", d["what"], f"/goods/parcels/{parcel_id}")
    await _tell_if_ready(parcel_id, d)


@router.post("/parcels/{parcel_id}/contacts", status_code=204)
async def contacts(parcel_id: str, body: ParcelContacts, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"], "sender")
    needs = await _needs(d)
    if "documents" in needs:
        raise HTTPException(status_code=409, detail="Check the truck's documents first")
    saved = await db.parcels.update_one({"id": parcel_id, "status": "accepted"}, {"$set": {k: v.strip() for k, v in body.model_dump().items()}})
    if not saved.matched_count:
        raise HTTPException(status_code=409, detail="You can add these after the truck owner accepts, until pickup")
    if "contacts" in needs:
        await _tell_if_ready(parcel_id, d)


@router.post("/parcels/{parcel_id}/accept", status_code=204)
async def accept(parcel_id: str, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"], "carrier")
    # Claim the parcel first so it can never take space twice.
    claimed = await db.parcels.update_one({"id": parcel_id, "status": "requested"},
                                          {"$set": {"status": "accepted", "pickup_code": _new_code(), "delivery_code": _new_code()}})
    if not claimed.modified_count:
        raise HTTPException(status_code=409, detail="This request is no longer waiting")
    room = await db.goods_trips.update_one({"id": d["trip_id"], "status": "open", "free_kg": {"$gte": d["weight_kg"]}}, {"$inc": {"free_kg": -d["weight_kg"]}})
    if not room.modified_count:
        await db.parcels.update_one({"id": parcel_id}, {"$set": {"status": "requested"}})
        raise HTTPException(status_code=409, detail="Not enough free space on this trip")
    await notify(d["sender_id"], "accepted", "Your parcel request was accepted", "Check the truck's documents and add the receiver's details to get the pickup code.", f"/goods/parcels/{parcel_id}")


@router.post("/parcels/{parcel_id}/cancel", status_code=204)
async def cancel(parcel_id: str, user: dict = Depends(require_user)):
    """Sender cancels, or the carrier refuses (also after looking at it at pickup)."""
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    by_carrier = d["carrier_id"] == uid
    new = "declined" if by_carrier else "cancelled"
    before = await db.parcels.find_one_and_update({"id": parcel_id, "status": {"$in": ["requested", "accepted"]}}, {"$set": {"status": new}})
    if not before:
        raise HTTPException(status_code=409, detail="A parcel already picked up cannot be cancelled")
    if before["status"] == "accepted":
        await db.goods_trips.update_one({"id": d["trip_id"]}, {"$inc": {"free_kg": d["weight_kg"]}})
    await notify(d["sender_id"] if by_carrier else d["carrier_id"], "declined" if by_carrier else "cancelled",
                 "The carrier refused the parcel" if by_carrier else "The sender cancelled the parcel", d["what"], f"/goods/parcels/{parcel_id}")


async def _check_code(d: dict, field: str, code: str) -> None:
    if d.get("locked_until") and as_utc(d["locked_until"]) > utcnow():
        raise HTTPException(status_code=429, detail="Too many wrong codes — try again in 10 minutes")
    if not secrets.compare_digest(d[field].encode(), code.encode()):
        tries = d.get("tries", 0) + 1
        lock = utcnow() + CODE_LOCK if tries >= CODE_TRIES else None
        await db.parcels.update_one({"id": d["id"]}, {"$set": {"tries": 0 if lock else tries, "locked_until": lock}})
        raise HTTPException(status_code=400, detail="That code does not match")


@router.post("/parcels/{parcel_id}/pickup", status_code=204)
async def pickup(parcel_id: str, body: CodeAndPhoto, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"], "carrier")
    if d["status"] != "accepted":
        raise HTTPException(status_code=409, detail="This parcel is not waiting for pickup")
    if {"contacts", "price"} & set(await _needs(d)):
        raise HTTPException(status_code=409, detail="First agree the price, and ask the sender to add the receiver's details")
    _photo(body.photo)
    await _check_code(d, "pickup_code", body.code)
    await db.parcels.update_one({"id": parcel_id, "status": "accepted"}, {"$set": {"status": "picked", "pickup_photo": body.photo, "parcel_checked": body.parcel_checked, "tries": 0}})
    await notify(d["sender_id"], "confirmed", "Your parcel was picked up", "Open it to track it live, and send the delivery code to the receiver.", f"/goods/parcels/{parcel_id}")


@router.post("/parcels/{parcel_id}/deliver", status_code=204)
async def deliver(parcel_id: str, body: CodeAndPhoto, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"], "carrier")
    if d["status"] != "picked":
        raise HTTPException(status_code=409, detail="Pick the parcel up first")
    _photo(body.photo)
    await _check_code(d, "delivery_code", body.code)
    await db.parcels.update_one({"id": parcel_id, "status": "picked"},
                                {"$set": {"status": "delivered", "delivery_photo": body.photo, "delivered_at": utcnow()}, "$unset": {"position": ""}})
    await notify(d["sender_id"], "completed", "Your parcel was delivered", "See the delivery photo and rate the carrier.", f"/goods/parcels/{parcel_id}")
    await _end_delivered(user["user_id"])


@router.post("/location", status_code=204)
async def truck_location(body: Position, user: dict = Depends(require_user)):
    """One position for every parcel this carrier has on board."""
    await db.parcels.update_many({"carrier_id": user["user_id"], "status": "picked"},
                                 {"$set": {"position": body.model_dump(), "position_at": utcnow()}})


@router.post("/parcels/{parcel_id}/location", status_code=204)
async def location(parcel_id: str, body: Position, user: dict = Depends(require_user)):
    d = await _parcel(parcel_id, user["user_id"], "carrier")
    if d["status"] not in ("accepted", "picked"):
        raise HTTPException(status_code=409, detail="Location is shared only while the parcel is on its way")
    await db.parcels.update_one({"id": parcel_id}, {"$set": {"position": body.model_dump(), "position_at": utcnow()}})


@router.post("/parcels/{parcel_id}/rating", status_code=204)
async def rate(parcel_id: str, body: RatingCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    if d["status"] != "delivered":
        raise HTTPException(status_code=409, detail="You can rate after delivery")
    claimed = await db.parcels.update_one({"id": parcel_id, "rated_by": {"$ne": uid}}, {"$push": {"rated_by": uid}})
    if not claimed.modified_count:
        raise HTTPException(status_code=409, detail="You already rated this")
    mine = d["sender_id"] == uid
    name = d["sender_name"] if mine else d["carrier_name"]
    rating = Rating(connection_id=parcel_id, rater_id=uid, rater_name=name, ratee_id=d["carrier_id"] if mine else d["sender_id"],
                    stars=body.stars, comment=(body.comment or "").strip() or None)
    await db.ratings.insert_one(rating.model_dump())


@router.post("/parcels/{parcel_id}/report", status_code=204)
async def report(parcel_id: str, body: Reason, user: dict = Depends(require_user)):
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    other = d["carrier_id"] if d["sender_id"] == uid else d["sender_id"]
    await db.reports.insert_one({"reporter_id": uid, "reported_id": other, "parcel_id": parcel_id,
                                 "reason": body.reason.strip(), "created_at": utcnow()})
    await tell_who_can("support:view", "A parcel was reported", body.reason.strip(), "/admin/reports")


@router.post("/parcels/{parcel_id}/block", status_code=204)
async def block(parcel_id: str, user: dict = Depends(require_user)):
    uid = user["user_id"]
    d = await _parcel(parcel_id, uid)
    mine = d["sender_id"] == uid
    other = d["carrier_id"] if mine else d["sender_id"]
    # Blocking mid-delivery would strand the parcel, so finish that first.
    if await db.parcels.find_one({"status": "picked", "$or": [{"sender_id": uid, "carrier_id": other}, {"sender_id": other, "carrier_id": uid}]}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="A parcel is still on the way. Report a problem now, and block after delivery.")
    await block_user(uid, other, d["carrier_name"] if mine else d["sender_name"])
