"""The routes a traveller waits for. Telling them is in lib/ride_alerts.py."""

import uuid
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from clerk_auth import require_user
from lib.db import db
from lib.geo import haversine_km
from models.rides import Place, as_utc, utcnow

router = APIRouter(prefix="/ride-alerts", tags=["ride alerts"])
DAYS = 30
MOST = 10
SAME_KM = 1


class AlertCreate(BaseModel):
    pickup: Place
    destination: Place
    vehicle: Optional[Literal["car", "bike", "cab"]] = None


class RideAlert(AlertCreate):
    id: str
    expires_at: datetime


def _out(d: dict) -> RideAlert:
    return RideAlert(**{**d, "expires_at": as_utc(d["expires_at"])})


async def _mine(user_id: str) -> list[dict]:
    return await db.ride_alerts.find({"user_id": user_id, "expires_at": {"$gt": utcnow()}}, {"_id": 0}).sort("created_at", -1).to_list(50)


def _km(a: dict, b: Place) -> float:
    return haversine_km((a["point"]["lng"], a["point"]["lat"]), (b.point.lng, b.point.lat))


@router.get("", response_model=list[RideAlert])
async def my_alerts(user: dict = Depends(require_user)):
    return [_out(d) for d in await _mine(user["user_id"])]


@router.post("", response_model=RideAlert, status_code=201)
async def add_alert(body: AlertCreate, user: dict = Depends(require_user)):
    """Asking again for the same route starts its 30 days again."""
    if haversine_km((body.pickup.point.lng, body.pickup.point.lat), (body.destination.point.lng, body.destination.point.lat)) < SAME_KM:
        raise HTTPException(status_code=422, detail="From and To are the same place")
    mine = await _mine(user["user_id"])
    until = utcnow() + timedelta(days=DAYS)
    for d in mine:
        if _km(d["pickup"], body.pickup) < SAME_KM and _km(d["destination"], body.destination) < SAME_KM:
            await db.ride_alerts.update_one({"id": d["id"]}, {"$set": {"vehicle": body.vehicle, "expires_at": until}})
            return _out({**d, "vehicle": body.vehicle, "expires_at": until})
    if len(mine) >= MOST:
        raise HTTPException(status_code=409, detail=f"You wait for {MOST} routes already. Stop one first.")
    doc = {"id": str(uuid.uuid4()), "user_id": user["user_id"], **body.model_dump(), "created_at": utcnow(), "expires_at": until}
    await db.ride_alerts.insert_one(dict(doc))
    return _out(doc)


@router.delete("/{alert_id}", status_code=204)
async def stop_alert(alert_id: str, user: dict = Depends(require_user)):
    await db.ride_alerts.delete_one({"id": alert_id, "user_id": user["user_id"]})
