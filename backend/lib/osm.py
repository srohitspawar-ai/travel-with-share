"""OpenStreetMap clients: Nominatim (place search / reverse) and OSRM (road routes).

Both are the free public community servers. They are rate-limited and not licensed for
heavy commercial traffic — production should point NOMINATIM_URL / OSRM_URL at self-hosted
or paid instances (same API). Requests are serialised + cached to respect the 1 req/s policy.
"""

import asyncio
import logging
import os
import time
from collections import OrderedDict
from typing import Any, Optional

import httpx

from lib import geoapify, gmaps
from lib.geo import haversine_km, ROAD_FACTOR

logger = logging.getLogger(__name__)

NOMINATIM_URL = os.environ.get("NOMINATIM_URL", "https://nominatim.openstreetmap.org")
OSRM_URL = os.environ.get("OSRM_URL", "https://router.project-osrm.org")
USER_AGENT = "TravelWithShare/1.0 (ride-sharing app)"

_client = httpx.AsyncClient(timeout=10, headers={"User-Agent": USER_AGENT})
_nominatim_lock = asyncio.Lock()
_last_nominatim = 0.0
PHOTON_URL = os.environ.get("PHOTON_URL") or "https://photon.komoot.io/api"
INDIA_BOX = "68,6,98,37"
_cache: "OrderedDict[str, Any]" = OrderedDict()
_CACHE_MAX = 500


class UpstreamError(Exception):
    pass


def _cache_get(key: str) -> Optional[Any]:
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]
    return None


def _cache_put(key: str, value: Any) -> None:
    _cache[key] = value
    if len(_cache) > _CACHE_MAX:
        _cache.popitem(last=False)


def infer_place_type(category: str, kind: str) -> str:
    if category == "aeroway" or kind in ("aerodrome", "terminal"):
        return "airport"
    if category == "railway" or kind in ("station", "halt", "train_station"):
        return "railway"
    if kind in ("bus_stop", "bus_station") or category == "highway" and kind == "bus_stop":
        return "bus_stop"
    if kind in ("office", "commercial", "company") or category == "office":
        return "office"
    if kind in ("house", "residential", "apartments") or category == "building":
        return "home"
    return "other"


async def _nominatim(path: str, params: dict) -> Any:
    global _last_nominatim
    key = path + repr(sorted(params.items()))
    cached = _cache_get(key)
    if cached is not None:
        return cached
    async with _nominatim_lock:
        wait = 1.0 - (time.monotonic() - _last_nominatim)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            res = await _client.get(f"{NOMINATIM_URL}{path}", params={**params, "format": "jsonv2"})
        finally:
            _last_nominatim = time.monotonic()
    if res.status_code != 200:
        raise UpstreamError(f"place search unavailable ({res.status_code})")
    data = res.json()
    _cache_put(key, data)
    return data


async def search_places(q: str, near: Optional[tuple[float, float]] = None, limit: int = 6) -> list[dict]:
    if gmaps.enabled():
        key = f"g:search:{q}:{near}"
        cached = _cache_get(key)
        if cached is not None:
            return cached
        try:
            out = await gmaps.search_places(q, near, limit)
            _cache_put(key, out)
            return out
        except (gmaps.GoogleMapsError, httpx.HTTPError, ValueError) as exc:
            logger.warning("Google place search failed, trying the next provider: %s", exc)
    if geoapify.enabled():
        key = f"ga:search:{q}:{near}"
        cached = _cache_get(key)
        if cached is not None:
            return cached
        try:
            out = await geoapify.search_places(q, near, limit)
            if out:
                _cache_put(key, out)
                return out
        except (geoapify.GeoapifyError, httpx.HTTPError, ValueError, KeyError) as exc:
            # Log the type only: the exception text can contain the URL with the key.
            logger.warning("Geoapify search failed, using OpenStreetMap: %s", type(exc).__name__)
    params: dict = {"q": q, "limit": limit, "addressdetails": 0, "countrycodes": "in"}
    if near:
        lng, lat = near
        # Bias (not restrict) results to ~50 km around the user.
        params["viewbox"] = f"{lng - 0.5},{lat + 0.5},{lng + 0.5},{lat - 0.5}"
    rows = await _nominatim("/search", params)
    return [
        {
            "label": r.get("display_name", ""),
            "name": r.get("name") or r.get("display_name", "").split(",")[0],
            "lat": float(r["lat"]),
            "lng": float(r["lon"]),
            "place_type": infer_place_type(r.get("category", ""), r.get("type", "")),
        }
        for r in rows
    ]


async def _photon(q: str, near: Optional[tuple[float, float]], limit: int) -> list[dict]:
    """OpenStreetMap search made for typing (Nominatim does not allow a request per letter)."""
    params: dict = {"q": q, "limit": limit, "lang": "en", "bbox": INDIA_BOX}
    if near:
        params["lon"], params["lat"] = near
    res = await _client.get(PHOTON_URL, params=params, timeout=5)
    if res.status_code != 200:
        raise UpstreamError(f"suggestions unavailable ({res.status_code})")
    out = []
    for f in res.json().get("features", []):
        p, (lng, lat) = f["properties"], f["geometry"]["coordinates"]
        if p.get("countrycode", "IN") != "IN":
            continue
        parts = [p.get("name") or p.get("street"), p.get("street"), p.get("locality") or p.get("district"), p.get("city"), p.get("county"), p.get("state")]
        parts = list(dict.fromkeys(x for x in parts if x))
        if parts:
            out.append({"label": ", ".join(parts), "name": parts[0], "lat": float(lat), "lng": float(lng), "place_type": infer_place_type(p.get("osm_key", ""), p.get("osm_value", ""))})
    return out


async def suggest_places(q: str, near: Optional[tuple[float, float]] = None, limit: int = 6) -> list[dict]:
    """Suggestions while typing. Never raises: no answer just means no suggestions."""
    if near:
        near = (round(near[0], 2), round(near[1], 2))  # about 1 km, so nearby people share cached answers
    key = f"suggest:{q.lower()}:{near}"
    cached = _cache_get(key)
    if cached is not None:
        return cached
    sources = ([geoapify.search_places] if geoapify.enabled() else []) + [_photon]
    for source in sources:
        try:
            out = await source(q, near, limit)
        except (UpstreamError, geoapify.GeoapifyError, httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.warning("Suggestions failed: %s", type(exc).__name__)  # type only: the text can hold the key
            continue
        if out:
            _cache_put(key, out)
            return out
    return []


async def reverse_place(lat: float, lng: float) -> dict:
    if gmaps.enabled():
        try:
            return await gmaps.reverse_place(lat, lng)
        except (gmaps.GoogleMapsError, httpx.HTTPError, ValueError) as exc:
            logger.warning("Google reverse geocoding failed, using OpenStreetMap: %s", exc)
    if geoapify.enabled():
        try:
            out = await geoapify.reverse_place(lat, lng)
            if out:
                return out
        except (geoapify.GeoapifyError, httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Geoapify reverse failed, using OpenStreetMap: %s", type(exc).__name__)
    r = await _nominatim("/reverse", {"lat": round(lat, 6), "lon": round(lng, 6), "zoom": 18})
    if not r or "error" in r:
        return {"label": f"{lat:.5f}, {lng:.5f}", "name": "Pinned location", "lat": lat, "lng": lng, "place_type": "other"}
    return {
        "label": r.get("display_name", f"{lat:.5f}, {lng:.5f}"),
        "name": r.get("name") or r.get("display_name", "").split(",")[0],
        "lat": lat,
        "lng": lng,
        "place_type": infer_place_type(r.get("category", ""), r.get("type", "")),
    }


async def road_route(start: tuple[float, float], end: tuple[float, float]) -> dict:
    """Road route via OSRM; falls back to a straight-line estimate (source="estimate")
    so a broadcast never fails because the routing server is down."""
    key = f"route:{start}:{end}"
    cached = _cache_get(key)
    if cached is not None:
        return cached
    if gmaps.enabled():
        try:
            out = await gmaps.road_route(start, end)
            _cache_put(key, out)
            return out
        except (gmaps.GoogleMapsError, httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Google route failed, using OSRM: %s", exc)
    coords = f"{start[0]},{start[1]};{end[0]},{end[1]}"
    try:
        res = await _client.get(
            f"{OSRM_URL}/route/v1/driving/{coords}",
            params={"overview": "simplified", "geometries": "geojson"},
        )
        data = res.json()
        if res.status_code == 200 and data.get("code") == "Ok" and data.get("routes"):
            route = data["routes"][0]
            out = {
                "distance_km": round(route["distance"] / 1000, 2),
                "duration_min": round(route["duration"] / 60, 1),
                "geometry": route["geometry"]["coordinates"],
                "source": "osrm",
            }
            _cache_put(key, out)
            return out
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        logger.warning("OSRM route failed: %s", exc)
    km = haversine_km(start, end) * ROAD_FACTOR
    return {
        "distance_km": round(km, 2),
        "duration_min": round(km / 30 * 60, 1),  # ~30 km/h urban average
        "geometry": [list(start), list(end)],
        "source": "estimate",
    }
