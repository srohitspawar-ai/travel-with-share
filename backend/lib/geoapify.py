"""Optional Geoapify place search, limited to India. Active only when GEOAPIFY_API_KEY is set.

Returns the same shape as lib/osm.py; callers fall back to OpenStreetMap on any failure.
"""

import logging
import os
from typing import Optional

import httpx

AUTOCOMPLETE = "https://api.geoapify.com/v1/geocode/autocomplete"
REVERSE = "https://api.geoapify.com/v1/geocode/reverse"

# httpx logs full request URLs at INFO, and Geoapify takes its key in the URL.
logging.getLogger("httpx").setLevel(logging.WARNING)

_client = httpx.AsyncClient(timeout=10)


class GeoapifyError(Exception):
    pass


def _key() -> str:
    return os.environ.get("GEOAPIFY_API_KEY", "").strip()


def enabled() -> bool:
    return bool(_key())


def _place_type(category: str) -> str:
    if "airport" in category:
        return "airport"
    if "train" in category or "railway" in category:
        return "railway"
    if "bus" in category:
        return "bus_stop"
    if category.startswith("office"):
        return "office"
    if category.startswith("building"):
        return "home"
    return "other"


async def nearby(kind: str, lat: float, lng: float, radius_km: int, limit: int) -> list[dict]:
    """Places API results, shaped like OpenStreetMap elements."""
    category = {"airport": "airport", "railway": "public_transport.train", "bus_stop": "public_transport.bus"}[kind]
    return await places(category, lat, lng, radius_km, limit)


async def places(category: str, lat: float, lng: float, radius_km: int, limit: int) -> list[dict]:
    params = {"categories": category, "filter": f"circle:{lng},{lat},{radius_km * 1000}", "bias": f"proximity:{lng},{lat}", "limit": limit, "lang": "en", "apiKey": _key()}
    res = await _client.get("https://api.geoapify.com/v2/places", params=params)
    if res.status_code != 200:
        raise GeoapifyError(f"Geoapify places failed ({res.status_code})")
    return [
        {"lat": p["lat"], "lon": p["lon"], "tags": {**(p.get("datasource", {}).get("raw") or {}), "name": p.get("name", "")}}
        for p in (f["properties"] for f in res.json().get("features", []))
    ]


async def reverse_place(lat: float, lng: float) -> Optional[dict]:
    res = await _client.get(REVERSE, params={"lat": lat, "lon": lng, "lang": "en", "format": "json", "apiKey": _key()})
    if res.status_code != 200:
        raise GeoapifyError(f"Geoapify reverse failed ({res.status_code})")
    results = res.json().get("results", [])
    if not results:
        return None
    r = results[0]
    label = _full_label(r) or f"{lat:.5f}, {lng:.5f}"
    return {"label": label, "name": r.get("name") or label.split(",")[0], "lat": lat, "lng": lng, "place_type": _place_type(r.get("category", ""))}


def _full_label(r: dict) -> str:
    """Adds the district when it is missing: many villages share a name ("Loni Bk, MH, India")."""
    label = r.get("formatted", "")
    district = (r.get("county") or r.get("state_district") or "").removesuffix(" Subdistrict").removesuffix(" District").strip()
    parts = label.split(", ")
    # "Pune, Pune City" says nothing new.
    if not label or not district or district.lower() in label.lower() or parts[0].lower() in district.lower():
        return label
    parts.insert(max(1, len(parts) - 2), district)
    return ", ".join(parts)


async def search_places(q: str, near: Optional[tuple[float, float]] = None, limit: int = 6) -> list[dict]:
    params = {"text": q, "filter": "countrycode:in", "limit": limit, "lang": "en", "format": "json", "apiKey": _key()}
    if near:
        params["bias"] = f"proximity:{near[0]},{near[1]}"  # lng,lat
    res = await _client.get(AUTOCOMPLETE, params=params)
    if res.status_code != 200:
        raise GeoapifyError(f"Geoapify search failed ({res.status_code})")
    return [
        {
            "label": _full_label(r),
            "name": r.get("name") or r.get("formatted", "").split(",")[0],
            "lat": float(r["lat"]),
            "lng": float(r["lon"]),
            "place_type": _place_type(r.get("category", "")),
        }
        for r in res.json().get("results", [])
    ]
