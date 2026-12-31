"""Interest / connection requests, mutual acceptance, pickup point + fare agreement, chat.

Flow: pending → (host accepts) accepted → both agree fare AND pickup point → confirmed.
The *vehicle ride* is the booked cab / own car, or — when both only plan to book — the side
chosen as booker in the fare proposal. Planned cabs are never shown as booked.
"""

import re
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo import ReturnDocument

from clerk_auth import require_user
from lib.autoclose import ride_times
from lib.blocks import blocked_ids
from lib.busy import JOINED, PUBLISHED, drop_auto_ride, joined_ride, own_ride
from lib.chat import ChatState, links, read_chat, say
from lib.db import db
from lib.fare import calculate
from lib.matching import VEHICLES, breakdown, pair_allowed
from lib.names import first_name
from lib.notify import notify, release_due_rides
from lib.osm import road_route
from lib.seats import change_status, release, reserve
from lib.profiles import gender_of
from lib.passengers import passengers, tell_others
from lib.resplit import resplit
from models.profile import Rating, RatingCreate
from models.search import ContactShare, ContactState, LivePerson, LocationUpdate, RidePassenger, SharedContact, TrackState
from models.rides import (
    ChatMessage,
    ChatMessageCreate,
    Connection,
    ConnectionCreate,
    GeoPoint,
    FareProposal,
    FareProposalCreate,
    InterestCreate,
    LiveConnection,
    PickupProposalCreate,
    Ride,
    RideSummary,
    RouteInfo,
    as_utc,
    not_started,
    utcnow,
)
from routers.rides import OPEN_STATUSES, get_ride_or_404

router = APIRouter(prefix="/connections", tags=["connections"])

PAIR_ERRORS = {
    ("join", "join"): "Both of you are looking to join — one traveller needs to book a cab or drive",
}


def _summary(r: Ride) -> RideSummary:
    return RideSummary(
        id=r.id,
        owner_name=r.owner_name,
        participation=r.participation,
        mode=r.mode,
        pickup_label=r.pickup.label,
        destination_label=r.destination.label,
        departure_at=r.departure_at,
        route_km=r.route.distance_km,
        booked_fare=r.booked_fare,
        estimated_fare=r.estimated_fare,
        fuel_cost_per_km=r.fuel_cost_per_km,
        seats_total=r.seats_total,
        seat_price=r.seat_price,
        pickup_point=r.pickup,
        vehicle_type=r.vehicle_type,
    )


RIDE_STATE = {"_id": 0, "id": 1, "status": 1, "deleted_at": 1, "departure_at": 1, "route.duration_min": 1, "route.distance_km": 1}


def _add_times(d: dict, rides: dict[str, dict]) -> None:
    """The vehicle's times: both travellers follow them."""
    host_drives = d["to_ride"].get("participation") != "join"
    vehicle = rides.get(d.get("vehicle_ride_id") or d["to_ride" if host_drives else "from_ride"]["id"])
    if vehicle and vehicle.get("route"):
        d["leaves_at"], d["arrives_at"], d["closes_at"] = ride_times(vehicle["departure_at"], vehicle["route"])


async def _with_outcome(docs: list[dict]) -> list[Connection]:
    """The requests whose rides were not deleted, each with how it ended (None while it is still on)."""
    ids = [d[side]["id"] for d in docs for side in ("from_ride", "to_ride")]
    rides = {r["id"]: r async for r in db.rides.find({"id": {"$in": ids}}, RIDE_STATE)}
    out = []
    for d in docs:
        pair = [rides.get(d[side]["id"], {}) for side in ("from_ride", "to_ride")]
        if any(r.get("deleted_at") for r in pair):
            continue
        states = {r.get("status") for r in pair}
        if d["status"] in ("cancelled", "declined"):
            d["outcome"] = "cancelled"
        else:
            d["outcome"] = "completed" if "completed" in states else "cancelled" if "cancelled" in states else None
        _add_times(d, rides)
        out.append(Connection(**d))
    return out


async def _get_for_participant(conn_id: str, user_id: str) -> Connection:
    doc = await db.connections.find_one({"id": conn_id}, {"_id": 0})
    found = await _with_outcome([doc]) if doc and user_id in (doc["requester_id"], doc["host_id"]) else []
    if not found:
        raise HTTPException(status_code=404, detail="Request not found")
    return found[0]


def _shown(conn: Connection, uid: str) -> Connection:
    """What a traveller may see. Once the ride is over: their own route, how it ended and a first name."""
    if conn.outcome is None:
        return conn
    host = uid == conn.host_id
    mine = conn.to_ride if host else conn.from_ride
    theirs = conn.from_ride if host else conn.to_ride
    hidden = {k: None for k in ("booked_fare", "estimated_fare", "fuel_cost_per_km", "seat_price", "pickup_point", "vehicle_type")}
    name = first_name(conn.requester_name if host else conn.host_name)
    theirs = theirs.model_copy(update={
        **hidden, "owner_name": name, "pickup_label": mine.pickup_label, "destination_label": mine.destination_label,
        "departure_at": mine.departure_at, "route_km": mine.route_km,
    })
    return conn.model_copy(update={
        "from_ride" if host else "to_ride": theirs, "requester_name" if host else "host_name": name,
        "message": None, "fare_proposal": None, "seat_price": None, "pickup_point": None,
    })


def _still_on(conn: Connection) -> None:
    if conn.outcome is not None:
        raise HTTPException(status_code=409, detail="This ride is over, so chat and phone numbers are closed")


async def _save(conn_id: str, update: dict) -> Connection:
    update["updated_at"] = utcnow()
    doc = await db.connections.find_one_and_update(
        {"id": conn_id}, {"$set": update}, projection={"_id": 0}, return_document=ReturnDocument.AFTER
    )
    return Connection(**doc)


def _other(conn: Connection, uid: str) -> tuple[str, str]:
    """(other user id, my display name)"""
    if uid == conn.host_id:
        return conn.requester_id, conn.host_name
    return conn.host_id, conn.requester_name


async def _create(mine: Ride, theirs: Ride, user_id: str, message: str | None) -> Connection:
    if theirs.owner_id == user_id:
        raise HTTPException(status_code=400, detail="You cannot send a request to your own ride")
    if theirs.owner_id in await blocked_ids(user_id):
        raise HTTPException(status_code=403, detail="You can't send a request to this traveller")
    if await joined_ride(user_id):
        raise HTTPException(status_code=409, detail=JOINED)
    if mine.status != "active" or theirs.status != "active" or theirs.seats_available < 1:
        raise HTTPException(status_code=409, detail="One of these rides is no longer open")
    if theirs.departure_at < not_started():
        raise HTTPException(status_code=409, detail="This ride has already started")
    if not pair_allowed(mine.participation, theirs.participation):
        raise HTTPException(
            status_code=400,
            detail=PAIR_ERRORS.get((mine.participation, theirs.participation), "Both of you already have a vehicle — one of you should join the other"),
        )
    if (theirs.women_only and mine.owner_gender != "female") or (mine.women_only and theirs.owner_gender != "female"):
        raise HTTPException(status_code=403, detail="This is a women-only ride")
    existing = await db.connections.find_one(
        {
            "$or": [
                {"from_ride.id": mine.id, "to_ride.id": theirs.id},
                {"from_ride.id": theirs.id, "to_ride.id": mine.id},
            ],
            "status": {"$in": OPEN_STATUSES},
        },
        {"_id": 0, "id": 1},
    )
    if existing:
        raise HTTPException(status_code=409, detail="A request between these rides already exists")

    bd, _ = breakdown(mine, theirs, mine.preferences)
    conn = Connection(
        requester_id=user_id,
        requester_name=mine.owner_name,
        host_id=theirs.owner_id,
        host_name=theirs.owner_name,
        from_ride=_summary(mine),
        to_ride=_summary(theirs),
        message=(message or "").strip() or None,
        breakdown=bd,
        currency=theirs.currency,
    )
    await db.connections.insert_one(conn.model_dump())
    title = (f"{mine.owner_name} asks: Can I join you?" if mine.participation == "join"
             else f"{mine.owner_name} is interested in travelling together")
    await notify(theirs.owner_id, "request", title,
                 f"{round(bd.route_overlap_pct)}% route overlap · {bd.detour_km} km detour", f"/requests/{conn.id}")
    return conn


@router.post("", response_model=Connection, status_code=201)
async def send_request(body: ConnectionCreate, user: dict = Depends(require_user)):
    mine = await get_ride_or_404(body.from_ride_id)
    if mine.owner_id != user["user_id"]:
        raise HTTPException(status_code=404, detail="Ride not found")
    theirs = await get_ride_or_404(body.to_ride_id)
    return await _create(mine, theirs, user["user_id"], body.message)


@router.post("/interest", response_model=Connection, status_code=201)
async def express_interest(body: InterestCreate, user: dict = Depends(require_user)):
    """'I'm Interested – Let's Go Together' straight from a broadcast."""
    theirs = await get_ride_or_404(body.to_ride_id)
    if body.from_ride_id:
        mine = await get_ride_or_404(body.from_ride_id)
        if mine.owner_id != user["user_id"]:
            raise HTTPException(status_code=404, detail="Ride not found")
        return await _create(mine, theirs, user["user_id"], body.message)
    if theirs.owner_id == user["user_id"]:
        raise HTTPException(status_code=400, detail="You cannot send a request to your own ride")
    if theirs.owner_id in await blocked_ids(user["user_id"]):
        raise HTTPException(status_code=403, detail="You can't send a request to this traveller")
    if await joined_ride(user["user_id"]):
        raise HTTPException(status_code=409, detail=JOINED)
    if await own_ride(user["user_id"]):
        raise HTTPException(status_code=409, detail=PUBLISHED)
    # No ride of my own yet: mirror theirs. Joiner broadcasts get a planned cab, others get a join request.
    participation = "will_book" if theirs.participation == "join" else "join"
    my_gender = await gender_of(user["user_id"])
    if theirs.women_only and my_gender != "female":
        raise HTTPException(status_code=403, detail="This is a women-only ride")
    pickup = body.pickup if participation == "join" and body.pickup else theirs.pickup
    destination = body.destination if participation == "join" and body.destination else theirs.destination
    seats = body.seats if participation == "join" else theirs.seats_total
    if participation == "join" and seats > theirs.seats_available:
        raise HTTPException(status_code=409, detail=f"Only {theirs.seats_available} seat(s) left on this ride")
    route = RouteInfo(**await road_route(
        (pickup.point.lng, pickup.point.lat), (destination.point.lng, destination.point.lat)
    ))
    mine = Ride(
        owner_id=user["user_id"],
        owner_name=body.owner_name.strip(),
        participation=participation,
        mode="undecided" if participation == "will_book" else "none",
        pickup=pickup,
        destination=destination,
        departure_at=theirs.departure_at,
        seats_total=seats,
        seats_available=seats,
        estimated_fare=theirs.estimated_fare if participation == "will_book" else None,
        preferences=theirs.preferences,
        currency=theirs.currency,
        route=route,
        owner_gender=my_gender,
        women_only=theirs.women_only,
    )
    doc = mine.model_dump()
    doc["pickup_geo"] = {"type": "Point", "coordinates": [mine.pickup.point.lng, mine.pickup.point.lat]}
    doc["destination_geo"] = {"type": "Point", "coordinates": [mine.destination.point.lng, mine.destination.point.lat]}
    doc["announced"] = True
    doc["from_interest"] = True
    await db.rides.insert_one(doc)
    return await _create(mine, theirs, user["user_id"], body.message)


@router.get("", response_model=list[Connection])
async def list_requests(
    box: Literal["incoming", "outgoing", "all"] = Query(default="all"),
    user: dict = Depends(require_user),
):
    uid = user["user_id"]
    if box == "incoming":
        q: dict = {"host_id": uid}
    elif box == "outgoing":
        q = {"requester_id": uid}
    else:
        q = {"$or": [{"host_id": uid}, {"requester_id": uid}]}
    docs = await db.connections.find(q, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return [_shown(c, uid) for c in await _with_outcome(docs)]


@router.get("/live", response_model=list[LiveConnection])
async def live_requests(user: dict = Depends(require_user)):
    """Only what still matters: nothing cancelled or declined, and no ride that is over."""
    uid = user["user_id"]
    await release_due_rides()
    docs = await db.connections.find(
        {"$or": [{"host_id": uid}, {"requester_id": uid}], "status": {"$in": ["pending", "accepted", "confirmed"]}}, {"_id": 0}
    ).sort("updated_at", -1).to_list(200)
    ride_ids = [d[side]["id"] for d in docs for side in ("from_ride", "to_ride")]
    going = {r["id"]: r async for r in db.rides.find({"id": {"$in": ride_ids}, "status": {"$in": ["active", "full"]}, "deleted_at": None}, RIDE_STATE)}
    docs = [d for d in docs if d["from_ride"]["id"] in going and d["to_ride"]["id"] in going]
    for d in docs:
        _add_times(d, going)
    ids = [d["id"] for d in docs if d["status"] == "confirmed"]
    started = {c["connection_id"] async for c in db.ride_codes.find({"connection_id": {"$in": ids}, "started_at": {"$ne": None}}, {"_id": 0, "connection_id": 1})}
    sharing = {p["connection_id"] async for p in db.live_locations.find(
        {"connection_id": {"$in": ids}, "user_id": {"$ne": uid}, "updated_at": {"$gt": utcnow() - timedelta(minutes=2)}}, {"_id": 0, "connection_id": 1})}
    return [LiveConnection(**d, started=d["id"] in started, partner_live=d["id"] in sharing) for d in docs]


@router.get("/{conn_id}", response_model=Connection)
async def get_request(conn_id: str, user: dict = Depends(require_user)):
    return _shown(await _get_for_participant(conn_id, user["user_id"]), user["user_id"])


async def _cancel_other_requests(user_id: str, keep: str) -> None:
    """Once a traveller has a seat, their other waiting requests are withdrawn."""
    others = await db.connections.find(
        {"$or": [{"requester_id": user_id}, {"host_id": user_id}], "status": {"$in": ["pending", "accepted"]}, "id": {"$ne": keep}}, {"_id": 0}
    ).to_list(100)
    for d in others:
        other = Connection(**d)
        if not await change_status(other.id, ["pending", "accepted"], {"status": "cancelled"}):
            continue
        if other.requester_id == user_id:
            await drop_auto_ride(other.from_ride.id)
        to, name = _other(other, user_id)
        await notify(to, "cancelled", f"{name} has joined another ride", "Their request with you was withdrawn.", f"/requests/{other.id}")


async def _confirm(conn_id: str, allowed: list[str], update: dict, passenger_ride_id: str) -> Connection:
    """Take the request first, then the seats, so one request can never take seats twice."""
    before = await change_status(conn_id, allowed, update)
    if not before:
        raise HTTPException(status_code=409, detail="This request was already answered")
    if not await reserve(update["vehicle_ride_id"], passenger_ride_id, update["party_size"]):
        await change_status(conn_id, ["confirmed"], {k: before[k] for k in update if k in before})
        raise HTTPException(status_code=409, detail="Not enough seats left on this ride")
    return Connection(**await db.connections.find_one({"id": conn_id}, {"_id": 0}))


@router.post("/{conn_id}/accept", response_model=Connection)
async def accept(conn_id: str, user: dict = Depends(require_user)):
    """The owner accepting is the whole agreement: the seat is reserved and the ride is confirmed."""
    conn = await _get_for_participant(conn_id, user["user_id"])
    if conn.host_id != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the ride owner can accept this request")
    if conn.status not in ("pending", "accepted"):  # "accepted" = requests from the older two-step flow
        raise HTTPException(status_code=409, detail=f"Request is already {conn.status}")
    booker_id, vehicle_ride_id = _resolve_booker(conn, "host")
    vehicle, passenger = (conn.to_ride, conn.from_ride) if vehicle_ride_id == conn.to_ride.id else (conn.from_ride, conn.to_ride)
    passenger_user = conn.requester_id if passenger.id == conn.from_ride.id else conn.host_id
    if await joined_ride(passenger_user):
        raise HTTPException(status_code=409, detail="This rider has already joined another ride")
    party = passenger.seats_total if passenger.participation == "join" else 1
    update = {
        "status": "confirmed", "party_size": party, "vehicle_ride_id": vehicle.id, "booker_id": booker_id,
        "seat_price": vehicle.seat_price,
        "pickup_point": passenger.pickup_point.model_dump() if passenger.pickup_point else None,
    }
    saved = await _confirm(conn_id, ["pending", "accepted"], update, passenger.id)
    await notify(conn.requester_id, "confirmed", f"{conn.host_name} accepted — ride confirmed", "Open the ride to see the details and chat.", f"/requests/{conn_id}")
    await tell_others(vehicle.id, passenger_user, f"{first_name(passenger.owner_name)} joined your ride")
    await _cancel_other_requests(passenger_user, conn_id)
    return saved


@router.post("/{conn_id}/decline", response_model=Connection)
async def decline(conn_id: str, user: dict = Depends(require_user)):
    conn = await _get_for_participant(conn_id, user["user_id"])
    if conn.host_id != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only the ride owner can decline this request")
    if conn.status != "pending":
        raise HTTPException(status_code=409, detail=f"Request is already {conn.status}")
    if not await change_status(conn_id, ["pending"], {"status": "declined"}):
        raise HTTPException(status_code=409, detail="This request was already answered")
    await notify(conn.requester_id, "declined", f"{conn.host_name} declined your request", "Try another traveller heading your way.", "/matches")
    await drop_auto_ride(conn.from_ride.id)
    return _shown(await _get_for_participant(conn_id, user["user_id"]), user["user_id"])


@router.post("/{conn_id}/cancel", response_model=Connection)
async def cancel(conn_id: str, user: dict = Depends(require_user)):
    conn = await _get_for_participant(conn_id, user["user_id"])
    before = await change_status(conn_id, OPEN_STATUSES, {"status": "cancelled"})
    if not before:
        raise HTTPException(status_code=409, detail="This request is already closed")
    conn = Connection(**before)
    if conn.status == "confirmed":
        await release(before)
    other, me_name = _other(conn, user["user_id"])
    await notify(other, "cancelled", f"{me_name} cancelled the shared journey", "The request is no longer active.", f"/requests/{conn_id}")
    saved = Connection(**await db.connections.find_one({"id": conn_id}, {"_id": 0}))
    await drop_auto_ride(conn.from_ride.id)
    if conn.status == "confirmed":
        vehicle = conn.vehicle_ride_id or conn.to_ride.id
        await resplit(vehicle)
        gone, name = (conn.requester_id, conn.requester_name) if vehicle == conn.to_ride.id else (conn.host_id, conn.host_name)
        await tell_others(vehicle, gone, f"{first_name(name)} is no longer on your ride")
    return _shown(saved.model_copy(update={"outcome": "cancelled"}), user["user_id"])


def _resolve_booker(conn: Connection, choice: str | None) -> tuple[str, str]:
    """Return (booker user id, vehicle ride id)."""
    host_p, req_p = conn.to_ride.participation, conn.from_ride.participation
    if host_p in VEHICLES or req_p == "join":
        return conn.host_id, conn.to_ride.id
    if req_p in VEHICLES or host_p == "join":
        return conn.requester_id, conn.from_ride.id
    # Both only plan to book a cab — the travellers pick who books.
    if choice is None:
        raise HTTPException(status_code=422, detail="Choose who will book the cab")
    return (conn.host_id, conn.to_ride.id) if choice == "host" else (conn.requester_id, conn.from_ride.id)


async def _maybe_confirm(conn: Connection) -> Connection:
    both = {conn.host_id, conn.requester_id}
    if not (conn.fare_proposal and both <= set(conn.fare_agreed_by) and conn.pickup_point and both <= set(conn.pickup_agreed_by)):
        return conn
    vehicle = conn.vehicle_ride_id or conn.to_ride.id
    passenger = conn.from_ride if vehicle == conn.to_ride.id else conn.to_ride
    party = passenger.seats_total if passenger.participation == "join" else 1
    await _confirm(conn.id, ["accepted"], {"status": "confirmed", "party_size": party, "vehicle_ride_id": vehicle}, passenger.id)
    for uid_, other_name in ((conn.host_id, conn.requester_name), (conn.requester_id, conn.host_name)):
        await notify(uid_, "confirmed", "Shared journey confirmed", f"You're travelling with {other_name}.", f"/requests/{conn.id}")
    await resplit(vehicle)  # everyone already on board now pays less
    return Connection(**await db.connections.find_one({"id": conn.id}, {"_id": 0}))


@router.post("/{conn_id}/fare", response_model=Connection)
async def propose_fare(conn_id: str, body: FareProposalCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status != "accepted":
        raise HTTPException(status_code=409, detail="Fares can be proposed once the request is accepted")
    booker_id, vehicle_ride_id = _resolve_booker(conn, body.booker)
    vehicle = conn.to_ride if vehicle_ride_id == conn.to_ride.id else conn.from_ride
    inp = body.input
    if vehicle.participation == "will_book":
        inp = inp.model_copy(update={"fare_is_estimate": True})  # a planned cab is never presented as booked
    other, name = _other(conn, uid)
    proposal = FareProposal(input=inp, result=calculate(inp), proposed_by=uid, proposed_by_name=name, proposed_at=utcnow())
    label = "estimated " if inp.fare_is_estimate else ""
    await notify(other, "fare", f"{name} proposed a {label}fare: {proposal.result.currency} {proposal.result.total:,.2f}", "Review and agree to confirm the journey.", f"/requests/{conn_id}")
    # A new / counter proposal resets agreement: only the proposer has agreed to it.
    return await _save(conn_id, {
        "fare_proposal": proposal.model_dump(), "fare_agreed_by": [uid],
        "booker_id": booker_id, "vehicle_ride_id": vehicle_ride_id,
    })


@router.post("/{conn_id}/fare/agree", response_model=Connection)
async def agree_fare(conn_id: str, user: dict = Depends(require_user)):
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status != "accepted":
        raise HTTPException(status_code=409, detail="This request is not awaiting fare agreement")
    if conn.fare_proposal is None:
        raise HTTPException(status_code=409, detail="No fare has been proposed yet")
    if uid in conn.fare_agreed_by:
        raise HTTPException(status_code=409, detail="You already agreed — waiting for the other traveller")
    conn = await _save(conn_id, {"fare_agreed_by": conn.fare_agreed_by + [uid]})
    return await _maybe_confirm(conn)


@router.post("/{conn_id}/pickup", response_model=Connection)
async def propose_pickup(conn_id: str, body: PickupProposalCreate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status != "accepted":
        raise HTTPException(status_code=409, detail="Pickup points can be agreed once the request is accepted")
    other, name = _other(conn, uid)
    await notify(other, "fare", f"{name} suggested a pickup point", body.place.label[:120], f"/requests/{conn_id}")
    return await _save(conn_id, {"pickup_point": body.place.model_dump(), "pickup_proposed_by": uid, "pickup_agreed_by": [uid]})


@router.post("/{conn_id}/pickup/agree", response_model=Connection)
async def agree_pickup(conn_id: str, user: dict = Depends(require_user)):
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status != "accepted":
        raise HTTPException(status_code=409, detail="This request is not awaiting agreement")
    if conn.pickup_point is None:
        raise HTTPException(status_code=409, detail="No pickup point has been suggested yet")
    if uid in conn.pickup_agreed_by:
        raise HTTPException(status_code=409, detail="You already agreed — waiting for the other traveller")
    conn = await _save(conn_id, {"pickup_agreed_by": conn.pickup_agreed_by + [uid]})
    return await _maybe_confirm(conn)


@router.get("/{conn_id}/co-riders", response_model=list[RidePassenger])
async def co_riders(conn_id: str, user: dict = Depends(require_user)):
    """Everyone confirmed on the vehicle, for people who are on it or have asked to join it."""
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.outcome is not None:
        return []
    vehicle = conn.vehicle_ride_id or (conn.from_ride.id if conn.to_ride.participation == "join" else conn.to_ride.id)
    return (await passengers([vehicle], uid, set(await blocked_ids(uid))))[vehicle]


@router.get("/{conn_id}/messages", response_model=list[ChatMessage])
async def list_messages(conn_id: str, user: dict = Depends(require_user)):
    _still_on(await _get_for_participant(conn_id, user["user_id"]))
    # Seeing the chat counts as reading its message alerts.
    await db.notifications.update_many(
        {"user_id": user["user_id"], "kind": "message", "link": {"$in": links(f"/requests/{conn_id}")}, "read": False}, {"$set": {"read": True, "read_at": utcnow()}}
    )
    docs = await db.messages.find({"connection_id": conn_id}, {"_id": 0}).sort("created_at", 1).to_list(500)
    return [ChatMessage(**d) for d in docs]


@router.post("/{conn_id}/messages", response_model=ChatMessage, status_code=201)
async def send_message(conn_id: str, body: ChatMessageCreate, user: dict = Depends(require_user)):
    conn = await _get_for_participant(conn_id, user["user_id"])
    if conn.status not in ("accepted", "confirmed"):
        raise HTTPException(status_code=409, detail="Chat opens once both travellers accept")
    _still_on(conn)
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Message is empty")
    other, name = _other(conn, user["user_id"])
    return await say(conn_id, user["user_id"], name, body, text, other, text[:120], f"/requests/{conn_id}")


@router.get("/{conn_id}/chat", response_model=ChatState)
async def live_chat(conn_id: str, version: str = Query(default="", max_length=120), peek: bool = False, user: dict = Depends(require_user)):
    conn = await _get_for_participant(conn_id, user["user_id"])
    if conn.status not in ("accepted", "confirmed"):
        raise HTTPException(status_code=409, detail="Chat opens once both travellers accept")
    _still_on(conn)
    return await read_chat(conn_id, user["user_id"], f"/requests/{conn_id}", version, peek)


@router.post("/{conn_id}/rating", response_model=Connection)
async def rate_traveller(conn_id: str, body: RatingCreate, user: dict = Depends(require_user)):
    """Rate your co-traveller once a shared journey is confirmed (one rating per person per journey)."""
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status != "confirmed":
        raise HTTPException(status_code=409, detail="You can rate once the shared journey is confirmed")
    if uid in conn.rated_by:
        raise HTTPException(status_code=409, detail="You already rated this journey")
    other, name = _other(conn, uid)
    rating = Rating(connection_id=conn_id, rater_id=uid, rater_name=name, ratee_id=other, stars=body.stars, comment=(body.comment or "").strip() or None)
    await db.ratings.insert_one(rating.model_dump())
    await notify(other, "confirmed", f"{name} rated you {body.stars}★", rating.comment or "Thanks for travelling together!", f"/requests/{conn_id}")
    saved = await _save(conn_id, {"rated_by": conn.rated_by + [uid]})
    return _shown(saved.model_copy(update={"outcome": conn.outcome}), uid)


# ---------------------------------------------------------------- contact sharing (mutual consent)
PHONE_RE = re.compile(r"^\+?[0-9][0-9 \-]{5,17}[0-9]$")
CONTACT_STATUSES = ("accepted", "confirmed")


async def _contact_state(conn: Connection, uid: str) -> ContactState:
    other_id, _ = _other(conn, uid)
    offers = {o["user_id"]: o async for o in db.contact_offers.find({"connection_id": conn.id, "phone": {"$ne": None}}, {"_id": 0})}
    mine, theirs = offers.get(uid), offers.get(other_id)
    contacts = []
    if mine and theirs and conn.status in CONTACT_STATUSES and conn.outcome is None:
        contacts = [SharedContact(user_id=o["user_id"], name=o["name"], phone=o["phone"], is_me=o["user_id"] == uid) for o in (mine, theirs)]
    return ContactState(my_consent=bool(mine), my_phone=mine["phone"] if mine else None, other_consented=bool(theirs), contacts=contacts)


@router.get("/{conn_id}/contact", response_model=ContactState)
async def contact_state(conn_id: str, user: dict = Depends(require_user)):
    conn = await _get_for_participant(conn_id, user["user_id"])
    return await _contact_state(conn, user["user_id"])


@router.put("/{conn_id}/contact", response_model=ContactState)
async def share_contact(conn_id: str, body: ContactShare, user: dict = Depends(require_user)):
    """I agree to share my phone number. The other traveller sees it only after they agree too."""
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    if conn.status not in CONTACT_STATUSES:
        raise HTTPException(status_code=409, detail="Contact details can be shared only after the request is accepted")
    _still_on(conn)
    phone = body.phone.strip()
    if not PHONE_RE.match(phone):
        raise HTTPException(status_code=422, detail="Enter a valid phone number, e.g. +91 98765 43210")
    other_id, my_name = _other(conn, uid)
    had = await db.contact_offers.find_one({"connection_id": conn.id, "user_id": uid, "phone": {"$ne": None}}, {"_id": 1})
    await db.contact_offers.update_one(
        {"connection_id": conn.id, "user_id": uid},
        {"$set": {"connection_id": conn.id, "user_id": uid, "name": my_name, "phone": phone, "updated_at": utcnow(), "withdrawn_at": None}},
        upsert=True,
    )
    state = await _contact_state(conn, uid)
    if not had:
        if state.contacts:
            await notify(other_id, "contact", "Phone numbers exchanged", f"You and {my_name} can now call each other.", f"/requests/{conn.id}")
        else:
            await notify(other_id, "contact", f"{my_name} agreed to share phone numbers", "Share yours to see each other's number.", f"/requests/{conn.id}")
    return state


@router.delete("/{conn_id}/contact", response_model=ContactState)
async def withdraw_contact(conn_id: str, user: dict = Depends(require_user)):
    """Withdraw consent: my number is hidden again (soft — the stored number is cleared)."""
    uid = user["user_id"]
    conn = await _get_for_participant(conn_id, uid)
    await db.contact_offers.update_one({"connection_id": conn.id, "user_id": uid}, {"$set": {"phone": None, "withdrawn_at": utcnow()}})
    return await _contact_state(conn, uid)


# --- Live location: opt-in, between the two travellers of an accepted request, while the ride is on. ---

LIVE_STALE = timedelta(minutes=2)


async def _live_journey(conn_id: str, user_id: str) -> tuple[Connection, Ride]:
    conn = await _get_for_participant(conn_id, user_id)
    host = await get_ride_or_404(conn.to_ride.id)
    other = await get_ride_or_404(conn.from_ride.id)
    if conn.status not in ("accepted", "confirmed") or {host.status, other.status} & {"completed", "cancelled"}:
        await db.live_locations.delete_many({"connection_id": conn_id})
        raise HTTPException(status_code=409, detail="Live tracking is only available while the shared ride is on")
    return conn, host


@router.get("/{conn_id}/location", response_model=TrackState)
async def get_locations(conn_id: str, user: dict = Depends(require_user)):
    conn, ride = await _live_journey(conn_id, user["user_id"])
    names = {conn.host_id: conn.host_name, conn.requester_id: conn.requester_name}
    docs = await db.live_locations.find({"connection_id": conn_id}, {"_id": 0}).to_list(2)
    fresh = utcnow() - LIVE_STALE
    people = [
        LivePerson(user_id=d["user_id"], name=names.get(d["user_id"], "Traveller"), is_me=d["user_id"] == user["user_id"],
                   lat=d["lat"], lng=d["lng"], accuracy=d.get("accuracy"), updated_at=as_utc(d["updated_at"]))
        for d in docs if as_utc(d["updated_at"]) >= fresh
    ]
    start, end = ride.pickup.point, ride.destination.point
    return TrackState(
        start=LocationUpdate(lat=start.lat, lng=start.lng),
        destination=LocationUpdate(lat=end.lat, lng=end.lng),
        route=[list(p) for p in ride.route.geometry],
        people=people,
    )


@router.post("/{conn_id}/location")
async def share_location(conn_id: str, body: LocationUpdate, user: dict = Depends(require_user)) -> dict:
    from routers.safety import end_if_arrived  # local: safety imports this module

    conn, _ = await _live_journey(conn_id, user["user_id"])
    await db.live_locations.update_one(
        {"connection_id": conn_id, "user_id": user["user_id"]},
        {"$set": {"lat": body.lat, "lng": body.lng, "accuracy": body.accuracy, "updated_at": utcnow()}},
        upsert=True,
    )
    return {"ended": await end_if_arrived(conn, user["user_id"], GeoPoint(lat=body.lat, lng=body.lng), body.accuracy)}


@router.delete("/{conn_id}/location", status_code=204)
async def stop_sharing_location(conn_id: str, user: dict = Depends(require_user)):
    await _get_for_participant(conn_id, user["user_id"])
    await db.live_locations.delete_many({"connection_id": conn_id, "user_id": user["user_id"]})
