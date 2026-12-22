"""Live flight status (AeroDataBox via RapidAPI, the user's own key). Trains are manual —
there is no public Indian Railways API."""

import os
import re
import time
from datetime import date, datetime

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from clerk_auth import require_user
from models.rides import FlightStatus

router = APIRouter(prefix="/travel", tags=["travel"])

_cache: dict[tuple[str, str], tuple[float, FlightStatus]] = {}
CACHE_TTL = 15 * 60  # one upstream lookup per flight/date per 15 min


def _utc(v) -> datetime | None:
    s = v.get("utc") if isinstance(v, dict) else v if isinstance(v, str) else None
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00").replace(" ", "T"))
    except ValueError:
        return None


@router.get("/flight-status", response_model=FlightStatus)
async def flight_status(
    flight: str = Query(min_length=2, max_length=12),
    date_local: date = Query(alias="date"),
    _user: dict = Depends(require_user),
):
    key = os.environ.get("RAPIDAPI_KEY")
    if not key:
        raise HTTPException(status_code=503, detail="Live flight status is not set up yet — enter the arrival time manually")
    number = re.sub(r"\s+", "", flight).upper()
    if not re.fullmatch(r"[A-Z0-9-]{2,10}", number):
        raise HTTPException(status_code=422, detail="Invalid flight number")
    ck = (number, date_local.isoformat())
    hit = _cache.get(ck)
    if hit and time.monotonic() - hit[0] < CACHE_TTL:
        return hit[1]

    host = os.environ.get("RAPIDAPI_HOST", "aerodatabox.p.rapidapi.com")
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            res = await client.get(
                f"https://{host}/flights/number/{number}/{date_local.isoformat()}",
                headers={"X-RapidAPI-Key": key, "X-RapidAPI-Host": host, "Accept": "application/json"},
                params={"dateLocalRole": "Both", "withLocation": "false"},
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Flight status service unavailable — try again or enter the time manually")
    if res.status_code in (401, 403):
        raise HTTPException(status_code=502, detail="Flight status key was rejected — please update the RapidAPI key")
    if res.status_code == 429:
        raise HTTPException(status_code=503, detail="Flight status limit reached — try again later")
    if res.status_code == 204 or res.status_code == 404:
        raise HTTPException(status_code=404, detail="Flight not found for that date")
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail="Flight status lookup failed")
    data = res.json()
    if not isinstance(data, list) or not data:
        raise HTTPException(status_code=404, detail="Flight not found for that date")
    active = [x for x in data if x.get("status") not in ("Canceled", "CanceledUncertain")]
    item = (active or data)[0]
    arr = item.get("arrival") or {}
    ap = arr.get("airport") or {}
    loc = ap.get("location") or {}
    scheduled = _utc(arr.get("scheduledTime")) or _utc(arr.get("scheduledTimeUtc"))
    best = _utc(arr.get("actualTime")) or _utc(arr.get("revisedTime")) or _utc(arr.get("runwayTime")) or scheduled
    out = FlightStatus(
        flight_number=item.get("number") or number,
        status=item.get("status"),
        arrival_at=best,
        scheduled_arrival_at=scheduled,
        airport_name=ap.get("name"),
        airport_iata=ap.get("iata"),
        lat=loc.get("lat"),
        lng=loc.get("lon"),
    )
    _cache[ck] = (time.monotonic(), out)
    return out
