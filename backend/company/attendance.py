"""Check in, check out, and what a day looks like. Times come from the server, never from the phone's clock."""

from datetime import date, datetime, time, timedelta
from typing import Optional

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from company.office import INDIA, day_off, days_between, office, today
from lib.db import db
from models.rides import as_utc, utcnow

LONGEST_SHIFT = timedelta(hours=16)


def at(day: date, clock: str) -> datetime:
    return datetime.combine(day, time.fromisoformat(clock), INDIA)


async def _open_day(user_id: str) -> Optional[dict]:
    """Today, or last night's shift that is still going on."""
    d = await db.attendance.find_one({"user_id": user_id, "open": True}, {"_id": 0}, sort=[("day", -1)])
    if d and (d["day"] == today().isoformat() or as_utc(d["times"][-1]["in"]) > utcnow() - LONGEST_SHIFT):
        return d
    return None


async def check_in(user_id: str) -> None:
    if await _open_day(user_id):
        raise HTTPException(status_code=409, detail="You are already checked in")
    day, now = today().isoformat(), {"in": utcnow(), "out": None}
    try:
        await db.attendance.insert_one({"user_id": user_id, "day": day, "open": True, "times": [now]})
    except DuplicateKeyError:  # back after a break, or a second tap
        again = await db.attendance.update_one({"user_id": user_id, "day": day, "open": False}, {"$set": {"open": True}, "$push": {"times": now}})
        if not again.modified_count:
            raise HTTPException(status_code=409, detail="You are already checked in") from None


async def check_out(user_id: str) -> None:
    d = await _open_day(user_id)
    if not d:
        raise HTTPException(status_code=409, detail="Check in first")
    last = len(d["times"]) - 1
    await db.attendance.update_one({"user_id": user_id, "day": d["day"], "open": True, "times": {"$size": last + 1}}, {"$set": {"open": False, f"times.{last}.out": utcnow()}})


async def correct(user_id: str, day: str, first: str, last: str) -> None:
    """An approved correction replaces the day. Safe to run twice."""
    d = date.fromisoformat(day)
    await db.attendance.update_one({"user_id": user_id, "day": day}, {"$set": {"open": False, "corrected": True, "times": [{"in": at(d, first), "out": at(d, last)}]}}, upsert=True)


def _day(day: date, doc: Optional[dict], leave: Optional[float], rules: dict, begins: date) -> dict:
    """`leave` is 1, 0.5 or None for that day; `begins` is the first day this person is expected."""
    now, off = today(), day_off(day, rules)
    out = {"day": day, "state": "none", "text": off if off != "Weekly off" else None}
    if doc:
        times = [(as_utc(t["in"]), as_utc(t["out"]) if t["out"] else None) for t in doc["times"]]
        running = doc["open"]
        forgot = running and day < now and times[-1][0] <= utcnow() - LONGEST_SHIFT
        late = int((times[0][0] - at(day, rules["start"])).total_seconds() // 60)
        return {**out, "state": "forgot" if forgot else "working" if running else "done", "first_in": times[0][0], "last_out": None if running else times[-1][1],
                "since": times[-1][0] if running and not forgot else None, "minutes": sum(int((o - i).total_seconds() // 60) for i, o in times if o),
                "late_min": late if late > rules["grace_min"] and not off and not leave else 0, "corrected": bool(doc.get("corrected"))}
    if leave:
        return {**out, "state": "leave", "text": "Half day" if leave == 0.5 else None}
    if day < begins:
        return {**out, "text": None}
    if off:
        return {**out, "state": "off"}
    if day > now:
        return out
    return {**out, "state": "not_in" if day == now else "absent"}


async def days_of(people: list[dict], first: date, last: date) -> dict[str, list[dict]]:
    """Every day of every person asked for. `people` are rows of company.people.everyone."""
    rules, ids = await office(), [p["user_id"] for p in people]
    span = {"$gte": first.isoformat(), "$lte": last.isoformat()}
    docs = {(d["user_id"], d["day"]): d async for d in db.attendance.find({"user_id": {"$in": ids}, "day": span}, {"_id": 0})}
    leave: dict = {}
    async for r in db.work_requests.find({"kind": "leave", "status": "approved", "user_id": {"$in": ids}, "dates": {"$elemMatch": span}}, {"_id": 0, "user_id": 1, "dates": 1, "data.half": 1}):
        leave |= {(r["user_id"], d): 0.5 if r["data"].get("half") else 1 for d in r["dates"]}
    out = {}
    for p in people:
        begins = max(date.fromisoformat(x) for x in (p.get("joined_on"), rules["started_on"], "2000-01-01") if x)
        out[p["user_id"]] = [_day(d, docs.get((p["user_id"], d.isoformat())), leave.get((p["user_id"], d.isoformat())), rules, begins) for d in days_between(first, last)]
    return out


def totals(days: list[dict]) -> dict:
    return {"worked": sum(bool(d.get("first_in")) for d in days), "minutes": sum(d.get("minutes", 0) for d in days), "late": sum(bool(d.get("late_min")) for d in days),
            "leave": sum(0.5 if d["text"] == "Half day" else 1 for d in days if d["state"] == "leave"), "absent": sum(d["state"] == "absent" for d in days)}
