"""Admin portal for the support team: customers, reports, help messages, stopping an account, the team and the record of actions."""

import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from starlette.concurrency import run_in_threadpool

from clerk_auth import clerk_primary_email, require_user
from company.access import NOT_ON_TEAM, OWNER, access_of, can, check_grant, check_level, role_doc, role_of
from company.bootstrap import claim_ceo
from company import projects
from company.approvals import tidy, waiting_query
from company.catalog import PERMISSIONS, said, with_view
from company.models import LogRow
from company.people import ensure_employee, person_leaves
from company.scope import visible_ids
from lib.admin import log, name_of, staff_name, stop_account
from lib.db import db
from lib.notify import notify
from lib.passengers import area
from lib.profiles import rating_summaries
from models.rides import as_utc, utcnow

router = APIRouter(prefix="/admin", tags=["admin"])

# Pressing only "Block" also saves a row, without words. That is not a report.
REAL = {"reason": {"$nin": ["", None]}}
OPEN = {**REAL, "status": {"$ne": "closed"}}
CLOSED = {**REAL, "status": "closed"}


INDIA = timezone(timedelta(hours=5, minutes=30))
INVITE_DAYS = timedelta(days=7)
PAGE = 30


class AdminMe(BaseModel):
    role: Optional[str] = None
    role_name: str = ""
    paused: bool = False
    customers: int = 0
    reports: int = 0
    help: int = 0
    documents: int = 0
    tasks: int = 0  # their tasks for today, or late
    approvals: int = 0  # requests waiting for this person's answer
    permissions: list[str] = []


class ReportRow(BaseModel):
    id: str
    kind: Literal["ride", "shared", "parcel"]
    reason: str
    reported_name: str
    created_at: datetime
    decision: Optional[str] = None


class ReportDetail(ReportRow):
    reporter_name: str
    trip: Optional[str] = None
    departure_at: Optional[datetime] = None
    other_reports: int
    rating: Optional[float] = None
    rating_count: int = 0
    stopped: bool
    on_team: bool
    has_phones: bool
    reported_id: str
    note: Optional[str] = None
    decided_by: Optional[str] = None


class ReportDecision(BaseModel):
    action: Literal["close", "warn", "stop"]
    note: str = Field(default="", max_length=300)


class PhoneNumber(BaseModel):
    name: str
    phone: str


class InviteCreate(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: EmailStr
    role: str = Field(min_length=2, max_length=40)
    permissions: Optional[list[str]] = Field(default=None, max_length=100)  # CEO only: everything this person may do, when it is not the same as the role


class Invite(BaseModel):
    token: str
    name: str
    email: str
    role: str
    role_name: str = ""
    added: list[str] = []  # in words, compared with the role
    blocked: list[str] = []
    expires_at: datetime


class CustomerRow(BaseModel):
    user_id: str
    name: str
    email: Optional[str] = None
    joined_at: Optional[datetime] = None
    stopped: bool
    reports: int


class CustomerPage(BaseModel):
    total: int
    items: list[CustomerRow]


class Company(BaseModel):
    customers: int
    new_customers: int
    rides_today: int
    rides_on_road: int
    parcels_today: int
    parcels_on_road: int
    trucks: int
    trucks_waiting: int
    late_reports: int
    help_waiting: int
    help_done: int
    reports_done: int
    documents_done: int


class Trip(BaseModel):
    id: str
    who: str
    user_id: str
    other: Optional[str] = None
    what: Optional[str] = None
    from_place: str
    to_place: str
    departure_at: datetime
    status: str
    seats: Optional[str] = None


class TripPage(BaseModel):
    total: int
    items: list[Trip]


class Going(BaseModel):
    kind: Literal["ride", "parcel"]
    text: str
    departure_at: datetime


class Problem(BaseModel):
    id: str
    kind: Literal["about", "sent", "help"]
    text: str
    created_at: datetime
    closed: bool


class Customer(CustomerRow):
    stop_reason: Optional[str] = None
    role: Optional[str] = None
    rides: int
    parcels_sent: int
    parcels_carried: int
    rating: Optional[float] = None
    rating_count: int = 0
    documents: Optional[str] = None
    has_phone: bool
    going: list[Going]
    problems: list[Problem]


class Note(BaseModel):
    note: str = Field(min_length=3, max_length=300)


class HelpRow(BaseModel):
    id: str
    user_id: str
    name: str
    text: str
    created_at: datetime
    reply: Optional[str] = None
    replied_by: Optional[str] = None


class Reply(BaseModel):
    reply: str = Field(min_length=2, max_length=1000)


@router.get("/me", response_model=AdminMe)
async def me(user: dict = Depends(require_user)):
    """Everyone may ask; people outside the team get no role and no numbers."""
    role = await role_of(user["user_id"])
    if not role and await claim_ceo(user["user_id"]):
        role = OWNER
    access = await access_of(user["user_id"])
    if not access:
        return AdminMe(paused=bool(role))
    await db.users.update_one({"user_id": user["user_id"], "$or": [{"last_seen_at": None}, {"last_seen_at": {"$lt": utcnow() - timedelta(minutes=5)}}]}, {"$set": {"last_seen_at": utcnow()}})
    may = access.permissions
    await tidy()
    return AdminMe(
        role=access.role, role_name=access.role_name, permissions=sorted(may),
        customers=await db.users.count_documents(NOT_ON_TEAM) if "customers:view" in may else 0,
        reports=await db.reports.count_documents(OPEN) if "support:view" in may else 0,
        help=await db.help_messages.count_documents({"status": "open"}) if "support:view" in may else 0,
        documents=await db.goods_carriers.count_documents({"status": "pending"}) if "truck_documents:view" in may else 0,
        tasks=await projects.due_count(user["user_id"]),
        approvals=await db.work_requests.count_documents(await waiting_query(user["user_id"])),
    )


# --- Reports ---
def _row(d: dict, name: str) -> dict:
    kind = "parcel" if d.get("parcel_id") else "shared" if d.get("connection_id") else "ride"
    return {"id": str(d["_id"]), "kind": kind, "reason": d["reason"], "reported_name": name, "created_at": as_utc(d["created_at"]), "decision": d.get("decision")}


async def _report(report_id: str) -> dict:
    try:
        d = await db.reports.find_one({"_id": ObjectId(report_id), **REAL})
    except InvalidId:
        d = None
    if not d:
        raise HTTPException(status_code=404, detail="Report not found")
    return d


@router.get("/reports", response_model=list[ReportRow])
async def reports(closed: bool = False, _user: dict = Depends(can("support:view"))):
    docs = await db.reports.find(CLOSED if closed else OPEN).sort("created_at", -1).to_list(100)
    return [ReportRow(**_row(d, d.get("reported_name") or await name_of(d["reported_id"]))) for d in docs]


async def _parcel_of(d: dict) -> Optional[dict]:
    fields = {"_id": 0, "photo": 0, "pickup_photo": 0, "delivery_photo": 0}
    return await db.parcels.find_one({"id": d["parcel_id"]}, fields) if d.get("parcel_id") else None


@router.get("/reports/{report_id}", response_model=ReportDetail)
async def report(report_id: str, _user: dict = Depends(can("support:view"))):
    """What the team needs to decide. No chat and no phone number."""
    d = await _report(report_id)
    who, by = d["reported_id"], d["reporter_id"]
    trip = departure = None
    if parcel := await _parcel_of(d):
        trip, departure = f"{parcel['from_label']} to {parcel['to_label']}", parcel["departure_at"]
    elif d.get("connection_id"):
        c = await db.connections.find_one({"id": d["connection_id"]}, {"_id": 0, "from_ride": 1, "to_ride": 1, "vehicle_ride_id": 1})
        if c:
            r = c["from_ride"] if c.get("vehicle_ride_id") == c["from_ride"]["id"] else c["to_ride"]
            trip, departure = f"{r['pickup_label']} to {r['destination_label']}", r["departure_at"]
    elif d.get("ride_id"):
        r = await db.rides.find_one({"id": d["ride_id"]}, {"_id": 0, "pickup": 1, "destination": 1, "departure_at": 1})
        if r:
            trip, departure = f"{r['pickup']['label']} to {r['destination']['label']}", r["departure_at"]
    rating = (await rating_summaries([who])).get(who)
    account = await db.users.find_one({"user_id": who}, {"_id": 0, "stopped_at": 1}) or {}
    return ReportDetail(
        **_row(d, d.get("reported_name") or await name_of(who)), reporter_name=await name_of(by), trip=trip,
        departure_at=as_utc(departure) if departure else None,
        other_reports=await db.reports.count_documents({**REAL, "reported_id": who, "_id": {"$ne": d["_id"]}}),
        rating=rating[0] if rating else None, rating_count=rating[1] if rating else 0,
        stopped=bool(account.get("stopped_at")), on_team=bool(await role_of(who)), has_phones=bool(parcel), reported_id=who, note=d.get("note"), decided_by=d.get("decided_by"),
    )


@router.post("/reports/{report_id}/phones", response_model=list[PhoneNumber])
async def phones(report_id: str, user: dict = Depends(can("support:manage"))):
    """Only parcels have numbers. Looking at them is written down."""
    d = await _report(report_id)
    parcel = await _parcel_of(d)
    if not parcel:
        raise HTTPException(status_code=404, detail="There are no phone numbers for this report")
    carrier = await db.goods_carriers.find_one({"user_id": parcel["carrier_id"]}, {"_id": 0, "phone": 1}) or {}
    await log(user["user_id"], f"Looked at the phone numbers for a parcel report about {d.get('reported_name') or await name_of(d['reported_id'])}")
    found = [(f"{parcel['sender_name']} (sender)", parcel.get("sender_phone")), (f"{parcel['carrier_name']} (truck)", carrier.get("phone"))]
    return [PhoneNumber(name=n, phone=p) for n, p in found if p]


async def _not_on_team(user_id: str) -> None:
    if await role_of(user_id):
        raise HTTPException(status_code=409, detail="This person is on the admin team. Remove them from the team first.")


async def _stop(user_id: str, reason: str) -> None:
    await stop_account(user_id, reason)
    await notify(user_id, "cancelled", "Your account is stopped", f"Reason: {reason}", "/contact-support")


@router.post("/reports/{report_id}", status_code=204)
async def decide(report_id: str, body: ReportDecision, user: dict = Depends(can("support:manage"))):
    d = await _report(report_id)
    who, note = d["reported_id"], body.note.strip()
    if body.action != "close" and len(note) < 3:
        raise HTTPException(status_code=422, detail="Write a short reason. The person will see it.")
    if user["user_id"] in (who, d["reporter_id"]) and user["role"] != OWNER:
        raise HTTPException(status_code=403, detail="This report is about you or from you. Another team member must decide.")
    if body.action == "stop":
        await _not_on_team(who)
    # Two team members may press at the same moment: only one decision counts.
    claimed = await db.reports.update_one({"_id": d["_id"], "status": {"$ne": "closed"}}, {"$set": {
        "status": "closed", "decision": body.action, "note": note or None, "decided_by": await staff_name(user["user_id"]), "decided_at": utcnow()}})
    if not claimed.modified_count:
        raise HTTPException(status_code=409, detail="Another team member already decided this")
    name = d.get("reported_name") or await name_of(who)
    if body.action == "warn":
        await notify(who, "request", "A warning from the support team", note, "/profile")
    if body.action == "stop":
        await _stop(who, note)
    await notify(d["reporter_id"], "completed", "We checked your report", "Thank you for telling us.", "/")
    did = {"close": "Closed a report about", "warn": "Sent a warning to", "stop": "Stopped the account of"}[body.action]
    await log(user["user_id"], f"{did} {name}{f': {note}' if note else ''}")


# --- Company (CEO only) and the road ---
def _town(label: str) -> str:
    """The town, never someone's house address."""
    return area(label) or "Point on the map"


def _today() -> dict:
    start = utcnow().astimezone(INDIA).replace(hour=0, minute=0, second=0, microsecond=0)
    return {"$gte": start.astimezone(timezone.utc), "$lt": (start + timedelta(days=1)).astimezone(timezone.utc)}


# A passenger's own search is saved as a ride too ("join"). That is not a published ride.
PUBLISHED = {"participation": {"$ne": "join"}, "deleted_at": None}


@router.get("/company", response_model=Company)
async def company(_user: dict = Depends(can("dashboard:view"))):
    now = utcnow()
    week = now - timedelta(days=7)
    today = _today()
    return Company(
        customers=await db.users.count_documents(NOT_ON_TEAM),
        new_customers=await db.users.count_documents({**NOT_ON_TEAM, "created_at": {"$gte": week}}),
        rides_today=await db.rides.count_documents({**PUBLISHED, "departure_at": today, "status": {"$ne": "cancelled"}}),
        rides_on_road=await db.rides.count_documents({**PUBLISHED, "departure_at": {"$lte": now}, "status": {"$in": ["active", "full"]}}),
        parcels_today=await db.parcels.count_documents({"departure_at": today, "status": {"$nin": ["cancelled", "declined"]}}),
        parcels_on_road=await db.parcels.count_documents({"status": "picked"}),
        trucks=await db.goods_carriers.count_documents({}),
        trucks_waiting=await db.goods_carriers.count_documents({"status": "pending"}),
        late_reports=await db.reports.count_documents({**OPEN, "created_at": {"$lt": now - timedelta(days=1)}}),
        help_waiting=await db.help_messages.count_documents({"status": "open"}),
        help_done=await db.help_messages.count_documents({"replied_at": {"$gte": week}}),
        reports_done=await db.reports.count_documents({"decided_at": {"$gte": week}}),
        documents_done=await db.admin_log.count_documents({"created_at": {"$gte": week}, "action": {"$regex": "^(Approved|Refused) the truck documents"}}),
    )


@router.get("/rides", response_model=TripPage)
async def rides(past: bool = False, page: int = Query(default=0, ge=0, le=10_000), _user: dict = Depends(can("rides:view"))):
    query = {**PUBLISHED, "status": {"$nin": ["active", "full"]} if past else {"$in": ["active", "full"]}}
    fields = {"_id": 0, "id": 1, "owner_id": 1, "owner_name": 1, "pickup.label": 1, "destination.label": 1, "departure_at": 1, "status": 1, "seats_total": 1, "seats_available": 1}
    docs = await db.rides.find(query, fields).sort("departure_at", -1 if past else 1).skip(page * PAGE).to_list(PAGE)
    return TripPage(total=await db.rides.count_documents(query), items=[Trip(
        id=d["id"], who=d["owner_name"], user_id=d["owner_id"], from_place=_town(d["pickup"]["label"]), to_place=_town(d["destination"]["label"]),
        departure_at=as_utc(d["departure_at"]), status=d["status"], seats=f"{d['seats_total'] - d['seats_available']} of {d['seats_total']}") for d in docs])


@router.get("/parcels", response_model=TripPage)
async def parcels(past: bool = False, page: int = Query(default=0, ge=0, le=10_000), _user: dict = Depends(can("rides:view"))):
    going = ["requested", "accepted", "picked"]
    query = {"status": {"$nin": going} if past else {"$in": going}}
    fields = {"_id": 0, "id": 1, "sender_id": 1, "sender_name": 1, "carrier_name": 1, "what": 1, "weight_kg": 1, "from_label": 1, "to_label": 1, "departure_at": 1, "status": 1}
    docs = await db.parcels.find(query, fields).sort("departure_at", -1 if past else 1).skip(page * PAGE).to_list(PAGE)
    return TripPage(total=await db.parcels.count_documents(query), items=[Trip(
        id=d["id"], who=d["sender_name"], user_id=d["sender_id"], other=d["carrier_name"], what=f"{d['what']}, {d['weight_kg']:g} kg",
        from_place=_town(d["from_label"]), to_place=_town(d["to_label"]), departure_at=as_utc(d["departure_at"]), status=d["status"]) for d in docs])


# --- Customers ---
async def _rows(docs: list[dict]) -> list[dict]:
    ids = [d["user_id"] for d in docs]
    counts = {r["_id"]: r["n"] async for r in db.reports.aggregate([{"$match": {**REAL, "reported_id": {"$in": ids}}}, {"$group": {"_id": "$reported_id", "n": {"$sum": 1}}}])}
    return [{"user_id": d["user_id"], "name": await name_of(d["user_id"]), "email": d.get("email"), "stopped": bool(d.get("stopped_at")), "reports": counts.get(d["user_id"], 0),
             "joined_at": as_utc(d["created_at"]) if isinstance(d.get("created_at"), datetime) else None} for d in docs]


async def find_customers(q: str) -> dict:
    """People keep their name on their rides and parcels, so search there as well as by email and phone."""
    like = {"$regex": re.escape(q), "$options": "i"}
    ids = {*await db.rides.distinct("owner_id", {"owner_name": like}), *await db.goods_carriers.distinct("user_id", {"name": like}), *await db.parcels.distinct("sender_id", {"sender_name": like})}
    digits = re.sub(r"\D", "", q)
    if len(digits) >= 6:
        number = {"$regex": r"[ \-]*".join(digits[-10:])}
        ids |= {*await db.goods_carriers.distinct("user_id", {"phone": number}), *await db.parcels.distinct("sender_id", {"sender_phone": number})}
    return {"$or": [{"email": like}, {"name": like}, {"user_id": {"$in": list(ids)}}]}


@router.get("/customers", response_model=CustomerPage)
async def customers(q: str = Query(default="", max_length=80), show: Literal["all", "reported", "stopped"] = "all", page: int = Query(default=0, ge=0, le=10_000),
                    _user: dict = Depends(can("customers:view"))):
    # An employee is on the Employees page. Only a report about one still shows here.
    both: list[dict] = [{"deleted_at": None} if show == "reported" else NOT_ON_TEAM]
    if q.strip():
        both.append(await find_customers(q.strip()))
    if show == "stopped":
        both.append({"stopped_at": {"$ne": None}})
    if show == "reported":
        both.append({"user_id": {"$in": await db.reports.distinct("reported_id", REAL)}})
    query = {"$and": both}
    docs = await db.users.find(query, {"_id": 0}).sort([("created_at", -1), ("user_id", 1)]).skip(page * PAGE).to_list(PAGE)
    return CustomerPage(total=await db.users.count_documents(query), items=[CustomerRow(**r) for r in await _rows(docs)])


async def _customer(user_id: str) -> dict:
    d = await db.users.find_one({"user_id": user_id, "deleted_at": None}, {"_id": 0})
    if not d:
        raise HTTPException(status_code=404, detail="Customer not found")
    return d


async def _phones_of(user_id: str) -> list[PhoneNumber]:
    carrier = await db.goods_carriers.find_one({"user_id": user_id}, {"_id": 0, "phone": 1}) or {}
    sent = await db.parcels.find_one({"sender_id": user_id, "sender_phone": {"$nin": [None, ""]}}, {"_id": 0, "sender_phone": 1}, sort=[("created_at", -1)]) or {}
    found = [("Truck owner number", carrier.get("phone")), ("Parcel sender number", sent.get("sender_phone"))]
    return [PhoneNumber(name=n, phone=p) for n, p in found if p]


@router.get("/customers/{user_id}", response_model=Customer)
async def customer(user_id: str, user: dict = Depends(can("customers:view"))):
    """Everything support needs on one page. No chat, no address of a ride's passengers, no phone number."""
    d = await _customer(user_id)
    going = [Going(kind="ride", text=f"{_town(r['pickup']['label'])} to {_town(r['destination']['label'])}", departure_at=as_utc(r["departure_at"]))
             for r in await db.rides.find({"owner_id": user_id, "status": {"$in": ["active", "full"]}, "deleted_at": None}, {"_id": 0, "pickup": 1, "destination": 1, "departure_at": 1}).sort("departure_at", 1).to_list(10)]
    either = {"$or": [{"sender_id": user_id}, {"carrier_id": user_id}]}
    going += [Going(kind="parcel", text=f"{p['what']}: {_town(p['from_label'])} to {_town(p['to_label'])}", departure_at=as_utc(p["departure_at"]))
              for p in await db.parcels.find({**either, "status": {"$in": ["requested", "accepted", "picked"]}}, {"_id": 0, "what": 1, "from_label": 1, "to_label": 1, "departure_at": 1}).to_list(10)]
    problems = [Problem(id=str(r["_id"]), kind="about" if r["reported_id"] == user_id else "sent", text=r["reason"], created_at=as_utc(r["created_at"]), closed=r.get("status") == "closed")
                for r in await db.reports.find({**REAL, "$or": [{"reported_id": user_id}, {"reporter_id": user_id}]}).sort("created_at", -1).to_list(20)]
    problems += [Problem(id=h["id"], kind="help", text=h["text"], created_at=as_utc(h["created_at"]), closed=h["status"] == "closed")
                 for h in await db.help_messages.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(20)]
    if "support:view" not in user["permissions"]:  # reports and help messages are not their work
        problems = []
    rating = (await rating_summaries([user_id])).get(user_id)
    carrier = await db.goods_carriers.find_one({"user_id": user_id}, {"_id": 0, "status": 1}) or {}
    return Customer(
        **(await _rows([d]))[0], stop_reason=d.get("stop_reason"), role=await role_of(user_id), documents=carrier.get("status"),
        rides=await db.rides.count_documents({"owner_id": user_id, "participation": {"$ne": "join"}}),
        parcels_sent=await db.parcels.count_documents({"sender_id": user_id}), parcels_carried=await db.parcels.count_documents({"carrier_id": user_id, "status": "delivered"}),
        rating=rating[0] if rating else None, rating_count=rating[1] if rating else 0, has_phone="customers:manage" in user["permissions"] and bool(await _phones_of(user_id)),
        going=going, problems=sorted(problems, key=lambda x: (x.closed, -x.created_at.timestamp())),
    )


@router.post("/customers/{user_id}/phones", response_model=list[PhoneNumber])
async def customer_phones(user_id: str, user: dict = Depends(can("customers:manage"))):
    await _customer(user_id)
    await log(user["user_id"], f"Looked at the phone number of {await name_of(user_id)}")
    return await _phones_of(user_id)


@router.post("/customers/{user_id}/message", status_code=204)
async def message_customer(user_id: str, body: Note, user: dict = Depends(can("customers:manage"))):
    await _customer(user_id)
    await notify(user_id, "request", "Message from the support team", body.note.strip(), "/contact-support")
    await log(user["user_id"], f"Sent a message to {await name_of(user_id)}: {body.note.strip()}")


@router.post("/customers/{user_id}/stop", status_code=204)
async def stop_customer(user_id: str, body: Note, user: dict = Depends(can("customers:manage"))):
    d = await _customer(user_id)
    await _not_on_team(user_id)
    if d.get("stopped_at"):
        raise HTTPException(status_code=409, detail="This account is stopped already")
    await _stop(user_id, body.note.strip())
    await log(user["user_id"], f"Stopped the account of {await name_of(user_id)}: {body.note.strip()}")


@router.post("/customers/{user_id}/open", status_code=204)
async def open_customer(user_id: str, user: dict = Depends(can("customers:manage"))):
    """Undo a stop. Rides and parcels that were cancelled stay cancelled."""
    done = await db.users.update_one({"user_id": user_id, "stopped_at": {"$ne": None}}, {"$unset": {"stopped_at": "", "stop_reason": ""}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail="This account is not stopped")
    await notify(user_id, "confirmed", "Your account is open again", "You can use the app now.", "/")
    await log(user["user_id"], f"Opened the account of {await name_of(user_id)} again")


# --- Help messages ---
@router.get("/help", response_model=list[HelpRow])
async def help_messages(closed: bool = False, _user: dict = Depends(can("support:view"))):
    docs = await db.help_messages.find({"status": "closed" if closed else "open"}, {"_id": 0}).sort("created_at", -1 if closed else 1).to_list(100)
    return [HelpRow(**{**d, "created_at": as_utc(d["created_at"]), "name": await name_of(d["user_id"])}) for d in docs]


@router.post("/help/{message_id}", status_code=204)
async def answer(message_id: str, body: Reply, user: dict = Depends(can("support:manage"))):
    d = await db.help_messages.find_one_and_update({"id": message_id, "status": "open"}, {"$set": {
        "status": "closed", "reply": body.reply.strip(), "replied_by": await staff_name(user["user_id"]), "replied_at": utcnow()}})
    if not d:
        raise HTTPException(status_code=409, detail="Another team member already answered this")
    await notify(d["user_id"], "completed", "The support team answered you", body.reply.strip()[:180], "/contact-support")
    await log(user["user_id"], f"Answered a help message from {await name_of(d['user_id'])}")


# --- Team ---
@router.delete("/team/{user_id}", status_code=204)
async def remove_member(user_id: str, user: dict = Depends(can("employees:delete"))):
    role = await role_of(user_id)
    if not role:
        raise HTTPException(status_code=404, detail="This person is not on the team")
    if user_id == user["user_id"]:
        raise HTTPException(status_code=403, detail="You cannot remove yourself")
    reach = await visible_ids(user)
    if reach is not None and user_id not in reach:
        raise HTTPException(status_code=404, detail="This person is not on your list")
    await check_level(user, role)
    who = await staff_name(user_id)
    # The work name stays: old tasks and requests still say who it was. Deleting the account removes it.
    await db.users.update_one({"user_id": user_id}, {"$unset": {"admin_role": "", "work_paused_at": ""}})
    await person_leaves(user_id)
    await log(user["user_id"], f"Removed {who} from the team", "access", user_id)


@router.get("/invites", response_model=list[Invite])
async def invites(user: dict = Depends(can("employees:create"))):
    docs = await db.admin_invites.find({"expires_at": {"$gt": utcnow()}}, {"_id": 0}).sort("expires_at", -1).to_list(100)
    rows = []
    for d in docs:  # only links this person could have made
        r = await role_doc(d["role"])
        if user["role"] == OWNER or (r and r["level"] > user["level"]):
            rows.append(_invite_out(d, r["name"] if r else d["role"]))
    return rows


def _invite_out(d: dict, role_name: str = "") -> Invite:
    return Invite(**{**d, "role_name": role_name, "added": [said(x) for x in d.get("allow", [])], "blocked": [said(x) for x in d.get("deny", [])], "expires_at": as_utc(d["expires_at"])})


async def _keep_ceo_choice(user: dict, link: Optional[dict]) -> None:
    """Otherwise a new link for the same email would give back what the CEO blocked."""
    if link and user["role"] != OWNER and (link.get("allow") or link.get("deny")):
        raise HTTPException(status_code=403, detail="The CEO chose the access for this person. Only the CEO can change this link.")


@router.post("/invites", response_model=Invite, status_code=201)
async def invite(body: InviteCreate, user: dict = Depends(can("employees:create"))):
    """A private link for one employee. It works once, for 7 days, and only for the email it was made for."""
    await check_grant(user, body.role)
    email = body.email.strip().lower()
    allow, deny = [], []
    if body.permissions is not None:
        if user["role"] != OWNER:
            raise HTTPException(status_code=403, detail="Only the CEO can choose access for one person")
        if set(body.permissions) - PERMISSIONS:
            raise HTTPException(status_code=422, detail="Unknown permission")
        usual, wanted = set((await role_doc(body.role))["permissions"]), with_view(body.permissions)
        allow, deny = sorted(wanted - usual), sorted(usual - wanted)
    await _keep_ceo_choice(user, await db.admin_invites.find_one({"email": email, "expires_at": {"$gt": utcnow()}}, {"_id": 0}))
    known = await db.users.find_one({"email": email, "deleted_at": None}, {"_id": 0})
    if known and await role_of(known["user_id"]):
        raise HTTPException(status_code=409, detail="This person is on the team already. Remove them first to change their work.")
    doc = {"token": secrets.token_urlsafe(24), "name": body.name.strip(), "email": email, "role": body.role, "allow": allow, "deny": deny, "invited_by": user["user_id"], "expires_at": utcnow() + INVITE_DAYS}
    await db.admin_invites.delete_many({"email": email})  # an older link for the same person stops working
    await db.admin_invites.insert_one(dict(doc))
    await log(user["user_id"], f"Made a login link for {body.name.strip()} {email}, {(await role_doc(body.role))['name']}{_choice(doc)}")
    return _invite_out(doc)


def _choice(d: dict) -> str:
    parts = [f"{word} {', '.join(map(said, d[key]))}" for word, key in (("added", "allow"), ("blocked", "deny")) if d.get(key)]
    return f": {'; '.join(parts)}" if parts else ""


@router.delete("/invites/{token}", status_code=204)
async def cancel_invite(token: str, user: dict = Depends(can("employees:create"))):
    d = await db.admin_invites.find_one({"token": token}, {"_id": 0})
    if not d:
        raise HTTPException(status_code=404, detail="This link is gone already")
    await check_level(user, d["role"])
    await _keep_ceo_choice(user, d)
    await db.admin_invites.delete_one({"token": token})
    await log(user["user_id"], f"Cancelled the link for {d['email']}")


@router.post("/join/{token}", response_model=AdminMe)
async def join(token: str, user: dict = Depends(require_user)):
    """The employee opens the link and signs in with the same email."""
    uid = user["user_id"]
    d = await db.admin_invites.find_one({"token": token, "expires_at": {"$gt": utcnow()}}, {"_id": 0})
    if not d:
        raise HTTPException(status_code=404, detail="This link is old or was used already. Ask your admin for a new one.")
    account = await db.users.find_one({"user_id": uid}, {"_id": 0}) or {}
    email = account.get("email")
    if not email and account.get("clerk_id"):
        email = await run_in_threadpool(clerk_primary_email, account["clerk_id"])
    if (email or "").lower() != d["email"]:
        raise HTTPException(status_code=403, detail="This link is for another email. Sign out, then sign in with the email your admin used.")
    if await role_of(uid) == OWNER:
        raise HTTPException(status_code=409, detail="You are the CEO already")
    if not await role_doc(d["role"]):
        raise HTTPException(status_code=409, detail="This role was removed. Ask your admin for a new link.")
    if not (await db.admin_invites.delete_one({"token": token})).deleted_count:
        raise HTTPException(status_code=404, detail="This link was used already")
    # Before the role, so that what the CEO blocked is never open, not even for a moment.
    rules = [{"id": str(uuid.uuid4()), "user_id": uid, "permission": p, "effect": effect, "reason": "Chosen when this person was added", "expires_at": None,
              "given_by": await staff_name(d["invited_by"]), "created_at": utcnow()} for effect, key in (("allow", "allow"), ("deny", "deny")) for p in d.get(key, [])]
    await db.access_overrides.delete_many({"user_id": uid})
    if rules:
        await db.access_overrides.insert_many(rules)
    await db.users.update_one({"user_id": uid}, {"$set": {"admin_role": d["role"], "staff_name": d["name"]}})
    await ensure_employee(uid, manager_id=d["invited_by"] if await role_of(d["invited_by"]) else None)
    await log(uid, f"Joined the team as {(await role_doc(d['role']))['name']}{_choice(d)}", "access", uid)
    return await me(user)


@router.get("/log", response_model=list[LogRow])
async def who_did_what(_user: dict = Depends(can("audit:view"))):
    docs = await db.admin_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return [LogRow(**{**d, "created_at": as_utc(d["created_at"])}) for d in docs]
