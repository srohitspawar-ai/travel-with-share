"""Standalone fare-sharing calculator (no ride needed)."""

from typing import Optional

from fastapi import APIRouter, Query

from lib.fare import calculate, estimate_cab_fare
from models.fare import FareEstimate, FareInput, FareResult

router = APIRouter(prefix="/fare", tags=["fare"])


@router.post("/calculate", response_model=FareResult)
async def calculate_fare(body: FareInput):
    return calculate(body)


@router.get("/estimate", response_model=FareEstimate)
async def estimate(
    distance_km: float = Query(ge=0, le=5000),
    duration_min: float = Query(default=0, ge=0, le=6000),
    provider: str = Query(default="undecided", pattern="^(ola|uber|rapido|other|undecided)$"),
    rate_per_km: Optional[float] = Query(default=None, ge=0, le=500),
):
    return estimate_cab_fare(distance_km, duration_min, provider, rate_per_km)
