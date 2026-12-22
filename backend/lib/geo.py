"""Pure geometry helpers for route matching. Points are (lng, lat) tuples, matching GeoJSON order.

Planar math uses a local equirectangular projection — accurate to well under 1% at city /
intercity scales, which is all the matcher needs.
"""

import math
from typing import Sequence

EARTH_RADIUS_KM = 6371.0088
# Straight-line → road distance multiplier used for detour *estimates* (no extra routing calls).
ROAD_FACTOR = 1.3

Point = tuple[float, float]  # (lng, lat)


def haversine_km(a: Point, b: Point) -> float:
    lng1, lat1, lng2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(h)))


def road_km(a: Point, b: Point) -> float:
    return haversine_km(a, b) * ROAD_FACTOR


def bearing_deg(a: Point, b: Point) -> float:
    lng1, lat1, lng2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    y = math.sin(lng2 - lng1) * math.cos(lat2)
    x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(lng2 - lng1)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def bearing_diff_deg(x: float, y: float) -> float:
    d = abs(x - y) % 360
    return min(d, 360 - d)


def _xy(p: Point, lat0: float) -> tuple[float, float]:
    return (
        math.radians(p[0]) * EARTH_RADIUS_KM * math.cos(math.radians(lat0)),
        math.radians(p[1]) * EARTH_RADIUS_KM,
    )


def point_segment_km(p: Point, a: Point, b: Point) -> float:
    lat0 = p[1]
    px, py = _xy(p, lat0)
    ax, ay = _xy(a, lat0)
    bx, by = _xy(b, lat0)
    dx, dy = bx - ax, by - ay
    seg2 = dx * dx + dy * dy
    t = 0.0 if seg2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg2))
    cx, cy = ax + t * dx, ay + t * dy
    return math.hypot(px - cx, py - cy)


def point_polyline_km(p: Point, line: Sequence[Point]) -> float:
    if len(line) == 1:
        return haversine_km(p, line[0])
    return min(point_segment_km(p, line[i], line[i + 1]) for i in range(len(line) - 1))


def resample(line: Sequence[Point], n: int = 80) -> list[Point]:
    """n points evenly spaced *by distance* along the polyline (sparse highway segments
    would otherwise be under-weighted in overlap)."""
    if len(line) < 2:
        return list(line)
    cum = [0.0]
    for i in range(1, len(line)):
        cum.append(cum[-1] + haversine_km(line[i - 1], line[i]))
    total = cum[-1]
    if total == 0:
        return [line[0]]
    out: list[Point] = []
    j = 0
    for k in range(n):
        target = total * k / (n - 1)
        while j < len(cum) - 2 and cum[j + 1] < target:
            j += 1
        span = cum[j + 1] - cum[j]
        t = 0.0 if span == 0 else (target - cum[j]) / span
        a, b = line[j], line[j + 1]
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def coverage(route: Sequence[Point], other: Sequence[Point], tolerance_km: float) -> float:
    """Fraction (0–1) of `route` that runs within `tolerance_km` of `other`."""
    pts = resample(route)
    if not pts or len(other) == 0:
        return 0.0
    near = sum(1 for p in pts if point_polyline_km(p, other) <= tolerance_km)
    return near / len(pts)


def shared_trip_detour(
    a_pick: Point, a_drop: Point, b_pick: Point, b_drop: Point
) -> tuple[float, str]:
    """Best combined pickup/drop order for two travellers sharing one vehicle.
    Returns (extra km vs. the longer solo trip, order label). Road-factor estimate."""
    orders = {
        "Pickup A → Pickup B → Drop A → Drop B": [a_pick, b_pick, a_drop, b_drop],
        "Pickup A → Pickup B → Drop B → Drop A": [a_pick, b_pick, b_drop, a_drop],
        "Pickup B → Pickup A → Drop A → Drop B": [b_pick, a_pick, a_drop, b_drop],
        "Pickup B → Pickup A → Drop B → Drop A": [b_pick, a_pick, b_drop, a_drop],
    }
    best_label, best_km = "", math.inf
    for label, pts in orders.items():
        km = sum(road_km(pts[i], pts[i + 1]) for i in range(3))
        if km < best_km:
            best_label, best_km = label, km
    longest_solo = max(road_km(a_pick, a_drop), road_km(b_pick, b_drop))
    return max(0.0, best_km - longest_solo), best_label
