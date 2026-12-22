"""Profile + rating lookups shared by routers."""

from lib.db import db


async def gender_of(user_id: str) -> str:
    doc = await db.profiles.find_one({"user_id": user_id}, {"_id": 0, "gender": 1})
    return doc["gender"] if doc else "undisclosed"


async def rating_summaries(user_ids: list[str]) -> dict[str, tuple[float, int]]:
    if not user_ids:
        return {}
    rows = db.ratings.aggregate([
        {"$match": {"ratee_id": {"$in": list(set(user_ids))}}},
        {"$group": {"_id": "$ratee_id", "avg": {"$avg": "$stars"}, "n": {"$sum": 1}}},
    ])
    return {r["_id"]: (round(r["avg"], 1), r["n"]) async for r in rows}


async def with_ratings(rides: list) -> list:
    """Attach owner_rating / owner_rating_count to Ride models (in place)."""
    sums = await rating_summaries([r.owner_id for r in rides])
    for r in rides:
        if r.owner_id in sums:
            r.owner_rating, r.owner_rating_count = sums[r.owner_id]
    return rides
