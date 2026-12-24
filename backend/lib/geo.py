"""Pure geometry helpers for route matching. Points are (lng, lat) tuples, matching GeoJSON order.

Planar math uses a local equirectangular projection — accurate to well under 1% at city /
intercity scales, which is all the matcher needs.
"""

import math
from typing import Sequence

import numpy as np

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


def nearest_each(points: Sequence[Point], line: Sequence[Point]) -> tuple[np.ndarray, np.ndarray]:
    """For every point: (index, km) of the closest point of `line`. Same maths as haversine_km, all at once."""
    p, q = np.radians(np.asarray(points, dtype=float)), np.radians(np.asarray(line, dtype=float))
    lng1, lat1 = p[:, 0][:, None], p[:, 1][:, None]
    h = np.sin((q[:, 1] - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(q[:, 1]) * np.sin((q[:, 0] - lng1) / 2) ** 2
    i = h.argmin(axis=1)
    return i, 2 * EARTH_RADIUS_KM * np.arcsin(np.minimum(1.0, np.sqrt(h[np.arange(len(p)), i])))


def nearest(p: Point, line: Sequence[Point]) -> tuple[int, float]:
    """(index, km) of the point of `line` closest to `p`."""
    i, km = nearest_each([p], line)
    return int(i[0]), float(km[0])


def running_km(line: Sequence[Point]) -> np.ndarray:
    """Distance (km) covered at each point of a line, starting at 0."""
    r = np.radians(np.asarray(line, dtype=float))
    lng, lat = r[:, 0], r[:, 1]
    h = np.sin(np.diff(lat) / 2) ** 2 + np.cos(lat[:-1]) * np.cos(lat[1:]) * np.sin(np.diff(lng) / 2) ** 2
    return np.concatenate(([0.0], np.cumsum(2 * EARTH_RADIUS_KM * np.arcsin(np.minimum(1.0, np.sqrt(h))))))


def resample(line: Sequence[Point], n: int = 80) -> list[Point]:
    """n points evenly spaced *by distance* along the polyline (sparse highway segments
    would otherwise be under-weighted in overlap)."""
    if len(line) < 2:
        return list(line)
    pts = np.asarray(line, dtype=float)
    cum = running_km(pts)
    if cum[-1] == 0:
        return [line[0]]
    at = cum[-1] * np.arange(n) / (n - 1)
    return list(zip(np.interp(at, cum, pts[:, 0]).tolist(), np.interp(at, cum, pts[:, 1]).tolist()))


def coverage(route: Sequence[Point], other: Sequence[Point], tolerance_km: float) -> float:
    """Fraction (0–1) of `route` that runs within `tolerance_km` of `other`."""
    pts = resample(route)
    if not pts or len(other) == 0:
        return 0.0
    if len(other) == 1:
        return sum(haversine_km(p, other[0]) <= tolerance_km for p in pts) / len(pts)
    # Flat map around each point: one row per point, one column per segment of `other`.
    p, o = np.radians(np.asarray(pts, dtype=float)), np.radians(np.asarray(other, dtype=float))
    scale = np.cos(p[:, 1])[:, None] * EARTH_RADIUS_KM
    x, y = (o[None, :, 0] - p[:, None, 0]) * scale, (o[None, :, 1] - p[:, None, 1]) * EARTH_RADIUS_KM
    ax, ay, dx, dy = x[:, :-1], y[:, :-1], np.diff(x, axis=1), np.diff(y, axis=1)
    seg2 = dx * dx + dy * dy
    t = np.clip(-(ax * dx + ay * dy) / np.where(seg2 == 0, 1.0, seg2), 0.0, 1.0)
    near = (np.hypot(ax + t * dx, ay + t * dy).min(axis=1) <= tolerance_km).sum()
    return int(near) / len(pts)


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
