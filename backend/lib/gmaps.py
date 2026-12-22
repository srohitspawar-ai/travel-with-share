"""Google Maps Platform (the user's own key): Places Text Search (New), Geocoding, Routes.

Active only when GOOGLE_MAPS_SERVER_API_KEY is set (read at call time). Every function
returns the same shapes as lib/osm.py; callers fall back to OpenStreetMap on any failure.
The key is sent in a header (never in a logged URL) and never returned to clients.
"""

import logging
import os
from typing import Any, Optional

import httpx

logger = logging.getLogger(__name__)

PLACES_SEARCH = "https://places.googleapis.com/v1/places:searchText"
GEOCODE = "https://maps.googleapis.com/maps/api/geocode/json"
ROUTES = "https://routes.googleapis.com/directions/v2:computeRoutes"

_client = httpx.AsyncClient(timeout=10)


class GoogleMapsError(Exception):
    pass


def server_key() -> str:
    return os.environ.get("GOOGLE_MAPS_SERVER_API_KEY", "").strip()


def enabled() -> bool:
    return bool(server_key())


def place_type_from(types: list[str]) -> str:
    t = set(types or [])
    if t & {"airport", "international_airport"}:
        return "airport"
    if t & {"train_station", "transit_station", "subway_station", "light_rail_station"}:
        return "railway"
    if t & {"bus_station", "bus_stop"}:
        return "bus_stop"
    if t & {"corporate_office", "office", "business_center", "coworking_space"}:
        return "office"
    if t & {"premise", "subpremise", "street_address", "apartment_building", "housing_complex"}:
        return "home"
    return "other"


async def _post(url: str, body: dict, field_mask: str) -> Any:
    res = await _client.post(url, json=body, headers={"X-Goog-Api-Key": server_key(), "X-Goog-FieldMask": field_mask})
    if res.status_code != 200:
        # 401/403 = wrong key, API not enabled or billing off. Never log the key.
        logger.warning("Google Maps %s -> %s", url.split("/")[-1], res.status_code)
        raise GoogleMapsError(f"Google Maps request failed ({res.status_code})")
    return res.json()


async def search_places(q: str, near: Optional[tuple[float, float]] = None, limit: int = 6) -> list[dict]:
    body: dict = {"textQuery": q, "regionCode": "IN", "languageCode": "en", "pageSize": limit}
    if near:
        lng, lat = near
        body["locationBias"] = {"circle": {"center": {"latitude": lat, "longitude": lng}, "radius": 50000.0}}
    data = await _post(PLACES_SEARCH, body, "places.displayName,places.formattedAddress,places.location,places.types")
    out = []
    for p in data.get("places", []):
        loc = p.get("location") or {}
        if "latitude" not in loc:
            continue
        name = (p.get("displayName") or {}).get("text") or p.get("formattedAddress", "").split(",")[0]
        out.append({
            "label": p.get("formattedAddress") or name,
            "name": name,
            "lat": float(loc["latitude"]),
            "lng": float(loc["longitude"]),
            "place_type": place_type_from(p.get("types", [])),
        })
    return out


async def reverse_place(lat: float, lng: float) -> dict:
    res = await _client.get(GEOCODE, params={"latlng": f"{lat},{lng}", "language": "en", "region": "in", "key": server_key()})
    data = res.json() if res.status_code == 200 else {}
    if data.get("status") != "OK" or not data.get("results"):
        raise GoogleMapsError(f"Google geocoding failed ({data.get('status') or res.status_code})")
    r = data["results"][0]
    label = r.get("formatted_address") or f"{lat:.5f}, {lng:.5f}"
    return {"label": label, "name": label.split(",")[0], "lat": lat, "lng": lng, "place_type": place_type_from(r.get("types", []))}


def decode_polyline(encoded: str) -> list[list[float]]:
    """Google encoded polyline -> [[lng, lat], ...] (the app's GeoJSON order)."""
    coords, i, lat, lng = [], 0, 0, 0
    while i < len(encoded):
        for which in (0, 1):
            shift = result = 0
            while True:
                b = ord(encoded[i]) - 63
                i += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if which == 0:
                lat += delta
            else:
                lng += delta
        coords.append([lng / 1e5, lat / 1e5])
    return coords


async def road_route(start: tuple[float, float], end: tuple[float, float]) -> dict:
    """start/end are (lng, lat). Basic (traffic-unaware) driving route — the cheapest SKU."""
    def wp(p: tuple[float, float]) -> dict:
        return {"location": {"latLng": {"latitude": p[1], "longitude": p[0]}}}
    body = {"origin": wp(start), "destination": wp(end), "travelMode": "DRIVE", "routingPreference": "TRAFFIC_UNAWARE",
            "polylineQuality": "OVERVIEW", "polylineEncoding": "ENCODED_POLYLINE", "languageCode": "en-IN", "regionCode": "IN", "units": "METRIC"}
    data = await _post(ROUTES, body, "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline")
    if not data.get("routes"):
        raise GoogleMapsError("No driving route found")
    r = data["routes"][0]
    dur = str(r.get("duration", "0s"))
    seconds = float(dur[:-1]) if dur.endswith("s") else 0.0
    geometry = decode_polyline(r.get("polyline", {}).get("encodedPolyline", "")) or [list(start), list(end)]
    return {"distance_km": round(r.get("distanceMeters", 0) / 1000, 2), "duration_min": round(seconds / 60, 1), "geometry": geometry, "source": "google"}
