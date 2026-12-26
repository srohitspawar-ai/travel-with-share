"""Office time, weekly days off, holidays and kinds of leave. One row in `company_settings`, changed in the portal."""

from datetime import date, timedelta, timezone

from lib.db import db
from models.rides import utcnow

INDIA = timezone(timedelta(hours=5, minutes=30))
DEFAULT = {
    "start": "09:30", "end": "18:30", "grace_min": 10, "days_off": [6], "holidays": [],  # days_off: 0 is Monday, 6 is Sunday
    "leave_types": [{"id": "casual", "name": "Casual leave", "days": 12}, {"id": "sick", "name": "Sick leave", "days": 6}, {"id": "unpaid", "name": "Unpaid leave", "days": None}],
    "started_on": None,  # attendance is not expected before this day
}


def today() -> date:
    return utcnow().astimezone(INDIA).date()


async def office() -> dict:
    return {**DEFAULT, **(await db.company_settings.find_one({"_id": "office"}, {"_id": 0}) or {})}


async def change_office(**values) -> None:
    await db.company_settings.update_one({"_id": "office"}, {"$set": values}, upsert=True)


def days_between(first: date, last: date) -> list[date]:
    return [first + timedelta(days=n) for n in range((last - first).days + 1)]


def day_off(day: date, rules: dict) -> str | None:
    """The holiday's name, "Weekly off", or None for a working day."""
    for h in rules["holidays"]:
        if h["day"] == day.isoformat():
            return h["name"]
    return "Weekly off" if day.weekday() in rules["days_off"] else None


def show_days(n: float) -> str:
    return "half a day" if n == 0.5 else f"{n:g} day" + ("" if n == 1 else "s")
