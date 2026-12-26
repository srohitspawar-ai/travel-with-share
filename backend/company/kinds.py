"""The things a person can ask for. Each kind checks what was typed, says it in words, and does its work once approved."""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Annotated, Awaitable, Callable, Optional

from fastapi import HTTPException
from pydantic import BaseModel, Field, ValidationError

from company import attendance
from company.office import INDIA, day_off, days_between, office, show_days, today
from company.work_models import Clock, Needed, Note
from lib.db import db
from models.rides import utcnow

ACTIVE = ["open", "changes", "approved"]


def _no(text: str, code: int = 422) -> HTTPException:
    return HTTPException(status_code=code, detail=text)


def show_dates(first: date, last: date) -> str:
    year = "" if last.year == today().year else f" {last.year}"
    if first == last:
        return f"{first.day} {first:%b}{year}"
    return f"{first.day}{'' if (first.year, first.month) == (last.year, last.month) else f' {first:%b}'} to {last.day} {last:%b}{year}"


# --- Leave ---
class LeaveData(BaseModel):
    type: str = Field(max_length=40)
    start: date
    end: date
    half: bool = False
    reason: Needed


async def leave_used(user_id: str, year: int, skip: Optional[str] = None) -> dict[str, dict[str, float]]:
    """Days per kind of leave in one calendar year, approved ones and ones still waiting."""
    out: dict[str, dict[str, float]] = {}
    async for r in db.work_requests.find({"kind": "leave", "user_id": user_id, "status": {"$in": ACTIVE}, "id": {"$ne": skip}}, {"_id": 0, "status": 1, "dates": 1, "data": 1}):
        n = sum(d.startswith(str(year)) for d in r["dates"]) * (0.5 if r["data"].get("half") else 1)
        row = out.setdefault(r["data"]["type"], {"used": 0, "waiting": 0})
        row["used" if r["status"] == "approved" else "waiting"] += n
    return out


async def _leave(uid: str, d: LeaveData, skip: Optional[str]) -> dict:
    rules = await office()
    kind = next((t for t in rules["leave_types"] if t["id"] == d.type), None)
    if not kind:
        raise _no("Choose a kind of leave from the list")
    if d.end < d.start:
        raise _no("The last day must be after the first day")
    if d.half and d.start != d.end:
        raise _no("Half a day is only for one date")
    if d.start < today() - timedelta(days=30) or d.end > today() + timedelta(days=365):
        raise _no("Choose dates from the last 30 days up to one year ahead")
    dates = [x.isoformat() for x in days_between(d.start, d.end) if not day_off(x, rules)]
    if not dates:
        raise _no("These are already days off")
    clash = await db.work_requests.find_one({"kind": "leave", "user_id": uid, "status": {"$in": ACTIVE}, "id": {"$ne": skip}, "dates": {"$in": dates}}, {"_id": 0, "title": 1})
    if clash:
        raise _no(f"You already asked for leave on these dates: {clash['title']}", 409)
    each = 0.5 if d.half else 1
    if kind["days"] is not None:
        for year in {int(x[:4]) for x in dates}:
            row = (await leave_used(uid, year, skip)).get(d.type, {"used": 0, "waiting": 0})
            left = kind["days"] - row["used"] - row["waiting"]
            if sum(x.startswith(str(year)) for x in dates) * each > left:
                raise _no(f"You have {show_days(max(left, 0))} of {kind['name'].lower()} left in {year}. Choose fewer days or another kind.")
    n = len(dates) * each
    return {"title": f"{kind['name']}, {show_days(n)}, {show_dates(d.start, d.end)}", "facts": {"days": n}, "dates": dates, "key": f"leave:{uid}:{dates[0]}"}


# --- A wrong or missing day in attendance ---
class CorrectionData(BaseModel):
    day: date
    first: Clock
    last: Clock
    reason: Needed


async def _correction(uid: str, d: CorrectionData, skip: Optional[str]) -> dict:
    if d.day > today() or d.day < today() - timedelta(days=31):
        raise _no("You can correct the last 31 days")
    if d.last <= d.first:
        raise _no("Check-out must be after check-in")
    if attendance.at(d.day, d.last) > utcnow().astimezone(INDIA):
        raise _no("Check-out cannot be in the future")
    if await db.work_requests.find_one({"kind": "correction", "user_id": uid, "status": {"$in": ["open", "changes"]}, "data.day": d.day.isoformat(), "id": {"$ne": skip}}, {"_id": 1}):
        raise _no("You already sent a correction for this day", 409)
    return {"title": f"Attendance on {show_dates(d.day, d.day)}: {d.first} to {d.last}", "facts": {}, "key": f"correction:{uid}:{d.day}"}


async def _correct(r: dict) -> None:
    await attendance.correct(r["user_id"], r["data"]["day"], r["data"]["first"], r["data"]["last"])


# --- Anything else ---
class OtherData(BaseModel):
    title: Annotated[str, Field(min_length=3, max_length=80)]
    amount: Optional[float] = Field(default=None, gt=0, le=10_000_000)
    reason: Note = ""


async def _other(uid: str, d: OtherData, skip: Optional[str]) -> dict:
    return {"title": d.title.strip() + (f", ₹{d.amount:,.0f}" if d.amount else ""), "facts": {"amount": d.amount} if d.amount else {}, "key": None}


async def _nothing(r: dict) -> None:
    """Leave counts from the approved request itself, so there is nothing more to save."""


@dataclass(frozen=True)
class Kind:
    name: str
    facts: tuple[str, ...]
    data: type[BaseModel]
    build: Callable[[str, BaseModel, Optional[str]], Awaitable[dict]]
    approved: Callable[[dict], Awaitable[None]] = _nothing


KINDS = {
    "leave": Kind("Leave", ("days",), LeaveData, _leave),
    "correction": Kind("Attendance correction", (), CorrectionData, _correction, _correct),
    "other": Kind("Other request", ("amount",), OtherData, _other),
}


async def build(kind: str, uid: str, typed: dict, skip: Optional[str] = None) -> dict:
    """`skip` is the request being changed, so it does not clash with itself."""
    k = KINDS[kind]
    try:
        data = k.data(**typed)
    except ValidationError as e:
        field = str(e.errors()[0]["loc"][0]) if e.errors()[0]["loc"] else ""
        words = {"reason": "Write a short reason", "start": "Choose the first day", "end": "Choose the last day", "title": "Write what you need", "first": "Enter the check-in time", "last": "Enter the check-out time", "day": "Choose the day", "amount": "Enter a correct amount"}
        raise _no(words.get(field, "Fill in the form")) from None
    except TypeError:
        raise _no("Fill in the form") from None
    return {**await k.build(uid, data, skip), "data": data.model_dump(mode="json")}
