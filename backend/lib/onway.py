"""Does a published ride take somebody from A to B? Used by the ride search and by "Tell me when a ride comes"."""

import math

from lib.geo import haversine_km, nearest_each, resample
from models.rides import Ride

NEAR_KM = 10
FAR_KM = 50


def auto_radius_km(trip_km: float) -> float:
    """How far around From and To to look: the city itself on a short trip, up to the nearby
    talukas and district (50 km) on a long one. Half the trip at most, or a 10 km city ride
    would be offered rides from towns further away than the whole journey."""
    return min(FAR_KM, max(NEAR_KM, trip_km / 2))


def _progress_km(a: tuple, b: tuple, on: tuple, off: tuple) -> float:
    """How far getting on and off here takes you in your own direction (negative = backwards)."""
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    mx, my = (b[0] - a[0]) * k, b[1] - a[1]
    rx, ry = (off[0] - on[0]) * k, off[1] - on[1]
    length = math.hypot(mx, my)
    return (mx * rx + my * ry) / length * 111.2 if length else 0.0


def ride_line(ride: Ride) -> list[tuple[float, float]]:
    start, end = (ride.pickup.point.lng, ride.pickup.point.lat), (ride.destination.point.lng, ride.destination.point.lat)
    return [start, *resample([tuple(c) for c in ride.route.geometry] or [start, end], 200), end]


def near_ends(line: list[tuple[float, float]], a: tuple, b: tuple, from_km: float, to_km: float) -> tuple[float, float] | None:
    """How far the ride passes from A and from B, or None when it is too far away or goes the other way."""
    (ia, ib), (da, db_) = (x.tolist() for x in nearest_each([a, b], line))
    if da > from_km or db_ > to_km or ia >= ib:
        return None
    if max(da, db_) > NEAR_KM and _progress_km(a, b, line[ia], line[ib]) < haversine_km(a, b) / 2:
        return None
    return da, db_
