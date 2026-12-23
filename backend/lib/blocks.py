"""Blocking works both ways: neither traveller sees or can contact the other."""

from lib.db import db


async def blocked_ids(user_id: str) -> list[str]:
    rows = await db.blocks.find({"$or": [{"user_id": user_id}, {"blocked_id": user_id}]}, {"_id": 0}).to_list(500)
    return [r["blocked_id"] if r["user_id"] == user_id else r["user_id"] for r in rows]


async def cancel_parcels_between(a: str, b: str) -> None:
    """End parcels that are not picked up yet. A parcel already in the carrier's hands stays."""
    from lib.notify import notify  # imported here: lib.notify itself imports this file

    pair = {"$or": [{"sender_id": a, "carrier_id": b}, {"sender_id": b, "carrier_id": a}], "status": {"$in": ["requested", "accepted"]}}
    for p in await db.parcels.find(pair, {"_id": 0, "id": 1}).to_list(50):
        before = await db.parcels.find_one_and_update({"id": p["id"], "status": {"$in": ["requested", "accepted"]}}, {"$set": {"status": "cancelled"}})
        if not before:
            continue
        if before["status"] == "accepted":
            await db.goods_trips.update_one({"id": before["trip_id"]}, {"$inc": {"free_kg": before["weight_kg"]}})
        # No name or reason: the other person is only told the parcel is off.
        other = before["carrier_id"] if before["sender_id"] == a else before["sender_id"]
        await notify(other, "cancelled", "A parcel request was cancelled", before["what"], f"/goods/parcels/{p['id']}")
