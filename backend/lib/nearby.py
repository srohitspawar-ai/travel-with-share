"""Airports, railway stations and bus stops around a point, best choice first.

OpenStreetMap (Overpass) is the main source. Geoapify is the backup when GEOAPIFY_API_KEY is set.
"""

import logging
import os
import re

import httpx

from lib import geoapify
from lib.geo import haversine_km

logger = logging.getLogger(__name__)

OVERPASS_URL = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
RADIUS_KM = {"airport": 100, "railway": 30, "bus_stop": 10}
MAX_RESULTS = {"airport": 10, "railway": 30, "bus_stop": 40}

_client = httpx.AsyncClient(timeout=25, headers={"User-Agent": "TravelWithShare/1.0 (ride-sharing app)"})
_cache: dict[str, list[dict]] = {}


class NearbyError(Exception):
    pass


def _query(kind: str, lat: float, lng: float) -> str:
    around = f"(around:{RADIUS_KM[kind] * 1000},{lat},{lng})"
    if kind == "airport":
        body = f'nwr["aeroway"="aerodrome"]["name"]{around};out center;'
    elif kind == "railway":
        body = f'nwr["railway"~"^(station|halt)$"]["name"]["station"!~"subway|light_rail|monorail"]{around};out center;'
    else:
        # Separate outputs: bus stands first, then ordinary stops.
        body = f'nwr["amenity"="bus_station"]["name"]{around};out center;node["highway"="bus_stop"]["name"]{around};out center;'
    return f"[out:json][timeout:20];{body}"


def _rank(kind: str, name: str, tags: dict) -> int:
    """Lower is more relevant; distance breaks ties."""
    if kind == "airport":
        return 0 if tags.get("iata") else 1  # airports with flight codes before airfields
    if kind == "railway":
        if re.search(r"\b(junction|jn|terminus|central)\b", name, re.I):
            return 0
        return 2 if tags.get("railway") == "halt" else 1
    return 0 if tags.get("amenity") == "bus_station" else 1


def parse(kind: str, lat: float, lng: float, elements: list[dict]) -> list[dict]:
    found = []
    for e in elements:
        tags = e.get("tags") or {}
        at = e.get("center") or e
        name = (tags.get("name:en") or tags.get("name") or "").strip()
        if not name or "lat" not in at or "lon" not in at:
            continue
        km = haversine_km((lng, lat), (at["lon"], at["lat"]))
        label = f"{name} ({tags['iata']})" if kind == "airport" and tags.get("iata") else name
        found.append((_rank(kind, name, tags), km, label, name, float(at["lat"]), float(at["lon"])))
    found.sort()
    out, seen = [], set()
    for _, km, label, name, la, lo in found:
        key = name.casefold()  # both sides of the road share a stop name
        if key in seen:
            continue
        seen.add(key)
        out.append({"label": label, "name": label, "lat": la, "lng": lo, "place_type": kind, "distance_km": round(km, 1)})
    return out[: MAX_RESULTS[kind]]


async def nearby_places(kind: str, lat: float, lng: float) -> list[dict]:
    key = f"{kind}:{lat:.3f}:{lng:.3f}"
    if key in _cache:
        return _cache[key]
    out: list[dict] | None = None
    try:
        res = await _client.post(OVERPASS_URL, data={"data": _query(kind, lat, lng)})
        data = res.json() if res.status_code == 200 else {}
        # A "remark" means the server gave up part way (timeout / memory).
        if "elements" in data and not data.get("remark"):
            out = parse(kind, lat, lng, data["elements"])
        else:
            logger.warning("Overpass failed (%s)", res.status_code)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Overpass failed: %s", type(exc).__name__)
    if not out and geoapify.enabled():
        try:
            elements = await geoapify.nearby(kind, lat, lng, RADIUS_KM[kind], MAX_RESULTS[kind])
            out = parse(kind, lat, lng, elements)
        except (geoapify.GeoapifyError, httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Geoapify places failed: %s", type(exc).__name__)
    if out is None:
        raise NearbyError("Nearby search is busy, please try again")
    if len(_cache) >= 500:
        _cache.clear()
    _cache[key] = out
    return out
