"""Mechanics, petrol pumps, hospitals, hotels, food and police near a point, nearest first.

Same sources as lib/nearby.py: OpenStreetMap first, Geoapify as the backup. Mirrored in frontend/src/lib/roadHelp.ts.
"""

import logging
import re

import httpx

from lib import geoapify
from lib.food import foods, place_id, veg_label
from lib.geo import haversine_km
from lib.nearby import OVERPASS_URL, NearbyError

logger = logging.getLogger(__name__)

# kind: (OpenStreetMap filter, name when the map has none, Geoapify categories)
KINDS = {
    "mechanic": ('["shop"~"^(car_repair|motorcycle_repair|tyres)$"]', "Mechanic", "service.vehicle.repair"),
    "petrol": ('["amenity"="fuel"]', "Petrol pump", "service.vehicle.fuel"),
    "cng": ('["amenity"="fuel"]', "CNG pump", "service.vehicle.fuel"),
    "electric": ('["amenity"="charging_station"]', "Electric charger", "service.vehicle.charging_station"),
    "hospital": ('["amenity"~"^(hospital|clinic)$"]', "Hospital", "healthcare.hospital,healthcare.clinic_or_praxis"),
    "hotel": ('["tourism"~"^(hotel|guest_house|motel|hostel)$"]', "Hotel", "accommodation.hotel,accommodation.guest_house,accommodation.motel,accommodation.hostel"),
    "food": ('["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]', "Restaurant", "catering.restaurant,catering.fast_food,catering.cafe,catering.food_court"),
    "police": ('["amenity"="police"]', "Police station", "service.police"),
}
# Look close by first: in a city the wide circle holds thousands of places. On a highway the wide one is needed.
NEAR_KM, FAR_KM = 5, 30
MAX_KM = 50
ENOUGH = 5
MAX_RESULTS = 20
MAX_FOOD = 200  # searched and filtered on the phone, so it needs more than it shows
MAX_CACHED = 200
SAME_PLACE_KM = 0.2

_client = httpx.AsyncClient(timeout=8, headers={"User-Agent": "TravelWithShare/1.0 (ride-sharing app)"})
_cache: dict[str, list[dict]] = {}


def query(kind: str, lat: float, lng: float, km: int) -> str:
    return f"[out:json][timeout:15];nwr{KINDS[kind][0]}(around:{km * 1000},{lat},{lng});out center;"


# The gas companies' own pumps, and any pump with CNG in its name.
CNG_NAME = re.compile(r"\b(cng|mngl|mgl|igl|mahanagar gas|indraprastha gas|maharashtra natural gas|gujarat gas|adani (total )?gas|torrent gas)\b", re.I)
PLUGS = (("type2_combo", "CCS2"), ("type2", "Type 2"), ("type2_cable", "Type 2"), ("chademo", "CHAdeMO"), ("gb_dc", "GB/T"), ("typem", "15 amp socket"), ("typed", "5 amp socket"))


def sells(kind: str, tags: dict) -> bool:
    """Petrol pumps and CNG pumps are one thing on the map. This tells them apart."""
    if kind == "electric":
        return tags.get("access") not in ("private", "no")
    if kind not in ("petrol", "cng"):
        return True
    says = " ".join(str(tags.get(k) or "") for k in ("name", "name:en", "brand", "operator"))
    named, cng = bool(CNG_NAME.search(says)), tags.get("fuel:cng")
    if kind == "cng":
        return cng == "yes" or (named and cng != "no")
    other = any(k.startswith("fuel:") and k not in ("fuel:cng", "fuel:lpg") and v == "yes" for k, v in tags.items())
    return other or not named or bool(re.search("petrol|diesel", says, re.I))


def plugs(tags: dict) -> str:
    """"CCS2, Type 2. For cars": only what the map really says."""
    fits = list(dict.fromkeys(word for key, word in PLUGS if tags.get(f"socket:{key}") not in (None, "no", "0")))
    bikes = "yes" in (tags.get("motorcycle"), tags.get("scooter"))
    who = "cars and bikes" if tags.get("motorcar") == "yes" and bikes else "cars" if tags.get("motorcar") == "yes" else "bikes" if bikes else ""
    return ". ".join(x for x in (", ".join(fits), f"For {who}" if who else "") if x)


def phones(tags: dict) -> list[str]:
    """The numbers that can be dialled, best first."""
    out = []
    for key in ("phone", "contact:phone", "mobile", "contact:mobile"):
        for part in re.split(r"[;,/]", str(tags.get(key) or "")):
            number = re.sub(r"[^\d+]", "", part)
            if re.fullmatch(r"\+?\d{8,14}", number):
                out.append(number)
    return out


def repeated(found: list[tuple]) -> set[str]:
    """Numbers the map gives to hotels with different names. They reach the wrong place, so nobody should call them."""
    names: dict[str, set[str]] = {}
    for _, name, _, _, numbers, _ in found:
        for n in numbers:
            names.setdefault(n[-10:], set()).add(name.casefold())
    return {n for n, who in names.items() if len(who) > 1}


def parse(kind: str, lat: float, lng: float, elements: list[dict], most: int | None = None) -> list[dict]:
    most = most or (MAX_FOOD if kind == "food" else MAX_RESULTS)
    found = []
    for e in elements:
        tags = e.get("tags") or {}
        at = e.get("center") or e
        if at.get("lat") is None or at.get("lon") is None:
            continue
        if not sells(kind, tags):
            continue
        # A petrol pump without a name is still a petrol pump.
        company = (tags.get("operator") or tags.get("network")) if kind == "electric" else None
        name = str(tags.get("name:en") or tags.get("name") or tags.get("brand") or company or KINDS[kind][1]).strip()
        la, lo = float(at["lat"]), float(at["lon"])
        found.append((haversine_km((lng, lat), (lo, la)), name, la, lo, phones(tags), e))
    found.sort(key=lambda f: f[:4])
    wrong = repeated(found) if kind == "hotel" else set()
    out: list[dict] = []
    for km, name, la, lo, numbers, e in found:
        number = next((n for n in numbers if n[-10:] not in wrong), None)
        # The map often has one place twice, as a point and as a building. Two pumps of one brand are both kept.
        twin = next((o for o in out if o["name"].casefold() == name.casefold() and haversine_km((o["lng"], o["lat"]), (lo, la)) < SAME_PLACE_KM), None)
        if twin:
            if twin.get("id") and (other := place_id(e)):
                twin["id"] = min(twin["id"], other)  # the same number from every side of the road
            continue
        place = {"name": name, "lat": la, "lng": lo, "distance_km": round(km, 1), "phone": number}
        if kind == "food":
            tags = e.get("tags") or {}
            place |= {"id": place_id(e), "veg": veg_label(tags), "foods": foods(tags)}
        if kind == "electric":
            place["plugs"] = plugs(e.get("tags") or {})
        out.append(place)
        if len(out) == most:
            break
    return out


async def _osm(kind: str, lat: float, lng: float, km: int, most: int) -> list[dict] | None:
    try:
        res = await _client.post(OVERPASS_URL, data={"data": query(kind, lat, lng, km)})
        data = res.json() if res.status_code == 200 else {}
        if "elements" in data and not data.get("remark"):
            return parse(kind, lat, lng, data["elements"], most)
        logger.warning("Overpass failed (%s)", res.status_code)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Overpass failed: %s", type(exc).__name__)
    return None


async def help_places(kind: str, lat: float, lng: float, km: int | None = None) -> list[dict]:
    """`km` is the distance the person typed. Without it (older pages) the search widens by itself."""
    key = f"{kind}:{lat:.3f}:{lng:.3f}:{km}"
    if key in _cache:
        return _cache[key]
    most = MAX_FOOD if kind == "food" or km else MAX_RESULTS
    first, far, enough = (NEAR_KM, FAR_KM, ENOUGH) if km is None else (NEAR_KM if km > 2 * NEAR_KM else km, km, most)
    out, complete = await _osm(kind, lat, lng, first, most), True
    if out is not None and len(out) < enough and first < far:
        wide = await _osm(kind, lat, lng, far, most)
        out, complete = (out, False) if wide is None else (wide, True)
    if not out and geoapify.enabled():
        try:
            out = parse(kind, lat, lng, await geoapify.places(KINDS[kind][2], lat, lng, far, 100 if kind in ("food", "cng") else MAX_RESULTS), most)
        except (geoapify.GeoapifyError, httpx.HTTPError, ValueError, KeyError) as exc:
            logger.warning("Geoapify places failed: %s", type(exc).__name__)
    if out is None:
        raise NearbyError("Search is busy, please try again")
    if out and complete:
        if len(_cache) >= MAX_CACHED:
            _cache.clear()
        _cache[key] = out
    return out
