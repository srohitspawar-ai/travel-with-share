"""Blocking works both ways: neither traveller sees or can contact the other."""

from lib.db import db


async def blocked_ids(user_id: str) -> list[str]:
    rows = await db.blocks.find({"$or": [{"user_id": user_id}, {"blocked_id": user_id}]}, {"_id": 0}).to_list(500)
    return [r["blocked_id"] if r["user_id"] == user_id else r["user_id"] for r in rows]
