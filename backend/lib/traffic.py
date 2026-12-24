"""Real travel time. Map services give the time on empty roads: 17 minutes for a road that takes an
hour at 6 pm. This uses the distance and usual Indian speeds for that time of day instead."""

from datetime import datetime, timedelta, timezone

from models.rides import as_utc

IST = timezone(timedelta(hours=5, minutes=30))
CITY_KM = 35  # getting out of one town and into the next; the rest is highway


def _speeds(leaves: datetime) -> tuple[int, int]:
    """(city, highway) km/h, with stops and signals. Same numbers in frontend/src/lib/traffic.ts."""
    hour = as_utc(leaves).astimezone(IST).hour
    if 8 <= hour < 11 or 17 <= hour < 21:
        return 23, 45  # office hours: 34 km takes about 1 h 30 min
    if hour >= 22 or hour < 6:
        return 38, 55
    return 28, 50


def drive_minutes(distance_km: float, leaves: datetime, map_minutes: float = 0) -> int:
    city, highway = _speeds(leaves)
    minutes = min(distance_km, CITY_KM) / city * 60 + max(0, distance_km - CITY_KM) / highway * 60
    return max(5, round(max(minutes, map_minutes) / 5) * 5)  # slow hill roads: the map's time can be longer
