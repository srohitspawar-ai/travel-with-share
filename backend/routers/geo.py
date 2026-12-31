"""Place search, reverse geocoding and road-route preview (Google Maps when the key is set, else OpenStreetMap)."""

import logging
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from clerk_auth import require_user
from lib import gmaps
from lib.nearby import NearbyError, nearby_places
from lib.airports import add_airports
from lib.geo import haversine_km
from lib.roadhelp import MAX_KM, help_places
from lib.osm import UpstreamError, reverse_place, road_route, search_places, suggest_places
from models.rides import PlaceType, RouteInfo

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/geo", tags=["geo"])


class PlaceResult(BaseModel):
    label: str
    name: str
    lat: float
    lng: float
    place_type: PlaceType


def _nearest_namesake_first(places: list[dict], near: Optional[tuple[float, float]]) -> list[dict]:
    """Several villages can share a name: among those the closest one comes first. Other results keep their place."""
    if not near:
        return places
    out = list(places)
    for name in {p["name"].casefold() for p in places}:
        spots = [i for i, p in enumerate(places) if p["name"].casefold() == name]
        ranked = sorted((places[i] for i in spots), key=lambda p: haversine_km(near, (p["lng"], p["lat"])))
        for i, p in zip(spots, ranked):
            out[i] = p
    return out


class MapsProvider(BaseModel):
    provider: str  # "google" | "openstreetmap"


@router.get("/provider", response_model=MapsProvider)
async def provider():
    return MapsProvider(provider="google" if gmaps.enabled() else "openstreetmap")


@router.get("/search", response_model=list[PlaceResult])
async def search(
    q: str = Query(min_length=2, max_length=200),
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lng: Optional[float] = Query(default=None, ge=-180, le=180),
    _user: dict = Depends(require_user),
):
    try:
        near = (lng, lat) if lat is not None and lng is not None else None
        return add_airports(q, _nearest_namesake_first(await search_places(q.strip(), near), near), near)
    except Exception as exc:  # upstream down / rate limited
        if not isinstance(exc, (UpstreamError, httpx.HTTPError)):
            logger.exception("Place search has a bug")
        raise HTTPException(status_code=503, detail="Place search is not working right now. Try again") from exc


@router.get("/suggest", response_model=list[PlaceResult])
async def suggest(
    q: str = Query(min_length=2, max_length=200),
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lng: Optional[float] = Query(default=None, ge=-180, le=180),
    _user: dict = Depends(require_user),
):
    """Suggestions while the person types."""
    near = (lng, lat) if lat is not None and lng is not None else None
    return add_airports(q, _nearest_namesake_first(await suggest_places(q.strip(), near), near), near)


class NearbyPlace(PlaceResult):
    distance_km: float


@router.get("/nearby", response_model=list[NearbyPlace])
async def nearby(
    type: Literal["airport", "railway", "bus_stop"],
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    _user: dict = Depends(require_user),
):
    try:
        return await nearby_places(type, lat, lng)
    except NearbyError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


class HelpPlace(BaseModel):
    name: str
    lat: float
    lng: float
    distance_km: float
    phone: Optional[str] = None
    # Only for food
    id: Optional[str] = None
    veg: Optional[Literal["pure", "both", "some", "non"]] = None
    foods: str = ""
    # Only for electric chargers, when the map knows it: "CCS2, Type 2. For cars"
    plugs: str = ""


@router.get("/help", response_model=list[HelpPlace])
async def road_help(
    kind: Literal["mechanic", "petrol", "cng", "electric", "hospital", "hotel", "food", "police"],
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    km: Optional[int] = Query(default=None, ge=1, le=MAX_KM),
    _user: dict = Depends(require_user),
):
    try:
        return await help_places(kind, lat, lng, km)
    except NearbyError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.get("/reverse", response_model=PlaceResult)
async def reverse(
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    _user: dict = Depends(require_user),
):
    try:
        return await reverse_place(lat, lng)
    except Exception as exc:
        logger.warning("Place name of a map point not found: %s", type(exc).__name__)
        return PlaceResult(label=f"{lat:.5f}, {lng:.5f}", name="Pinned location", lat=lat, lng=lng, place_type="other")


@router.get("/route", response_model=RouteInfo)
async def route(
    from_lat: float = Query(ge=-90, le=90),
    from_lng: float = Query(ge=-180, le=180),
    to_lat: float = Query(ge=-90, le=90),
    to_lng: float = Query(ge=-180, le=180),
    _user: dict = Depends(require_user),
):
    return await road_route((from_lng, from_lat), (to_lng, to_lat))
