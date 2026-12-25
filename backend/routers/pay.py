"""Pay the ride or truck owner straight to their own UPI ID. The app never holds or sees the money."""

import re
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from clerk_auth import require_user
from lib.db import db
from models.rides import as_utc, utcnow
from routers.connections import _still_on
from routers.goods import _parcel
from routers.safety import _confirmed, _driver_and_rider

router = APIRouter(tags=["pay"])

# name@bank. A dot after the @ means it is an email address.
UPI = re.compile(r"[a-z0-9][a-z0-9._-]{1,99}@[a-z][a-z0-9]{1,29}")
PAY_AFTER_DELIVERY = timedelta(days=1)


class UpiId(BaseModel):
    upi_id: Optional[str] = Field(default=None, max_length=140)


class PayTo(BaseModel):
    name: str
    upi_id: Optional[str] = None  # None when they have not added one
    amount: Optional[float] = None  # None when no price was set


async def _upi_of(user_id: str) -> Optional[str]:
    return (await db.profiles.find_one({"user_id": user_id}, {"_id": 0, "upi_id": 1}) or {}).get("upi_id")


@router.get("/me/upi", response_model=UpiId)
async def my_upi(user: dict = Depends(require_user)):
    return UpiId(upi_id=await _upi_of(user["user_id"]))


@router.put("/me/upi", response_model=UpiId)
async def save_upi(body: UpiId, user: dict = Depends(require_user)):
    """An empty value removes it."""
    upi = (body.upi_id or "").strip().lower() or None
    if upi and not UPI.fullmatch(upi):
        raise HTTPException(status_code=422, detail="This is not a UPI ID. It looks like 9876543210@ybl or name@okaxis")
    uid = user["user_id"]
    await db.profiles.update_one({"user_id": uid}, {"$set": {"user_id": uid, "upi_id": upi}}, upsert=True)
    return UpiId(upi_id=upi)


@router.get("/connections/{conn_id}/pay", response_model=PayTo)
async def pay_ride(conn_id: str, user: dict = Depends(require_user)):
    """Only a confirmed passenger sees the ride owner's UPI ID, and only until the ride is over."""
    c = await _confirmed(conn_id, user["user_id"])
    _still_on(c)
    owner, passenger = _driver_and_rider(c)
    if user["user_id"] != passenger:
        raise HTTPException(status_code=409, detail="The passenger pays for this ride")
    amount = c.seat_price * c.party_size if c.seat_price else None
    return PayTo(name=c.host_name if owner == c.host_id else c.requester_name, upi_id=await _upi_of(owner), amount=amount)


@router.get("/goods/parcels/{parcel_id}/pay", response_model=PayTo)
async def pay_parcel(parcel_id: str, user: dict = Depends(require_user)):
    """Only the sender, once the parcel is picked up, and for a day after delivery."""
    d = await _parcel(parcel_id, user["user_id"], "sender")
    done = d.get("delivered_at")
    late = d["status"] == "delivered" and (not done or as_utc(done) + PAY_AFTER_DELIVERY < utcnow())
    if d["status"] not in ("picked", "delivered") or late:
        raise HTTPException(status_code=409, detail="You can pay after the parcel is picked up")
    return PayTo(name=d["carrier_name"], upi_id=await _upi_of(d["carrier_id"]), amount=d["price"] or None)
