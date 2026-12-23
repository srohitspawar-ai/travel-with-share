"""Smart route matching: destination + pickup proximity, real route overlap, direction and detour."""

from datetime import datetime

from lib.geo import bearing_deg, bearing_diff_deg, coverage, haversine_km, shared_trip_detour
from models.rides import MatchBreakdown, Ride, RidePreferences

OVERLAP_TOLERANCE_KM = 0.4  # route points within 400 m of the other route count as shared
MAX_DIRECTION_DIFF_DEG = 75  # travelling roughly the same way
MIN_OVERLAP = 0.3  # at least 30% of the shorter trip must run along the other route
VEHICLES = ("booked", "own_car")


def compatible_participations(p: str) -> list[str]:
    """Joiners need an organiser; two vehicles don't need each other; planners match anyone."""
    if p == "join":
        return ["will_book", "booked", "own_car"]
    if p in VEHICLES:
        return ["will_book", "join"]
    return ["will_book", "booked", "join", "own_car"]


def pair_allowed(a: str, b: str) -> bool:
    return b in compatible_participations(a)


WEIGHTS = {"overlap": 40, "destination": 30, "pickup": 20, "detour": 10}


def _pt(place) -> tuple[float, float]:
    return (place.point.lng, place.point.lat)


def breakdown(mine: Ride, theirs: Ride, prefs: RidePreferences) -> tuple[MatchBreakdown, bool]:
    """Returns (breakdown, compatible). `compatible` is False when direction or detour
    rules exclude the pair; radius limits are enforced by the database query."""
    a_pick, a_drop = _pt(mine.pickup), _pt(mine.destination)
    b_pick, b_drop = _pt(theirs.pickup), _pt(theirs.destination)

    dest_km = haversine_km(a_drop, b_drop)
    pick_km = haversine_km(a_pick, b_pick)

    dir_diff = bearing_diff_deg(bearing_deg(a_pick, a_drop), bearing_deg(b_pick, b_drop))
    both_long = haversine_km(a_pick, a_drop) > 0.5 and haversine_km(b_pick, b_drop) > 0.5

    mine_geo = [tuple(p) for p in mine.route.geometry]
    their_geo = [tuple(p) for p in theirs.route.geometry]
    # Coverage of the *shorter* trip by the longer one: a short trip that rides entirely
    # along a long one is a perfect share even though it covers little of the long route.
    if theirs.route.distance_km <= mine.route.distance_km:
        overlap = coverage(their_geo, mine_geo, OVERLAP_TOLERANCE_KM)
    else:
        overlap = coverage(mine_geo, their_geo, OVERLAP_TOLERANCE_KM)

    detour_km, order = shared_trip_detour(a_pick, a_drop, b_pick, b_drop)
    gap_min = abs((theirs.departure_at - mine.departure_at).total_seconds()) / 60

    dest_r = prefs.dest_radius_m / 1000
    pick_r = prefs.pickup_radius_m / 1000
    detour_fit = (
        max(0.0, 1 - detour_km / prefs.max_detour_km)
        if prefs.max_detour_km > 0
        else (1.0 if detour_km < 0.05 else 0.0)
    )
    score = (
        WEIGHTS["overlap"] * overlap
        + WEIGHTS["destination"] * max(0.0, 1 - dest_km / dest_r)
        + WEIGHTS["pickup"] * max(0.0, 1 - pick_km / pick_r)
        + WEIGHTS["detour"] * detour_fit
    )

    compatible = (
        not (both_long and dir_diff > MAX_DIRECTION_DIFF_DEG)
        and detour_km <= prefs.max_detour_km
        and overlap >= MIN_OVERLAP
        # Mutual: the other traveller's own limits must accept this pairing too.
        and dest_km * 1000 <= theirs.preferences.dest_radius_m
        and pick_km * 1000 <= theirs.preferences.pickup_radius_m
        and detour_km <= theirs.preferences.max_detour_km
        and gap_min <= theirs.preferences.time_window_min
        and pair_allowed(mine.participation, theirs.participation)
    )
    return (
        MatchBreakdown(
            dest_distance_km=round(dest_km, 2),
            pickup_distance_km=round(pick_km, 2),
            route_overlap_pct=round(overlap * 100, 1),
            direction_diff_deg=round(dir_diff, 1),
            detour_km=round(detour_km, 2),
            departure_gap_min=round(gap_min, 1),
            drop_order=order,
            score=round(min(100.0, score), 1),
        ),
        compatible,
    )


def gender_filter(mine: Ride) -> dict:
    """Women-only rides are shown to, and matched with, women only (self-declared)."""
    f: dict = {}
    if mine.women_only:
        f["owner_gender"] = "female"
    if mine.owner_gender != "female":
        f["women_only"] = {"$ne": True}
    return f


def radius_query(mine: Ride, prefs: RidePreferences, user_id: str, earliest: datetime, latest: datetime) -> dict:
    earth_km = 6378.1
    return {
        **gender_filter(mine),
        "status": "active",
        "deleted_at": None,
        "seats_available": {"$gt": 0},
        "owner_id": {"$ne": user_id},
        "participation": {"$in": compatible_participations(mine.participation)},
        "departure_at": {"$gte": earliest, "$lte": latest},
        "destination_geo": {
            "$geoWithin": {
                "$centerSphere": [[mine.destination.point.lng, mine.destination.point.lat], prefs.dest_radius_m / 1000 / earth_km]
            }
        },
        "pickup_geo": {
            "$geoWithin": {
                "$centerSphere": [[mine.pickup.point.lng, mine.pickup.point.lat], prefs.pickup_radius_m / 1000 / earth_km]
            }
        },
    }
