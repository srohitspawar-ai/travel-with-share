"""Who already has a seat on a ride, shown to others as a first name and an area. Never an address."""

import re

from lib.blocks import blocked_ids
from lib.db import db
from lib.names import first_name
from lib.notify import notify
from lib.profiles import rating_summaries
from models.search import RidePassenger

STATES = {
    "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chhattisgarh", "delhi", "goa", "gujarat", "haryana",
    "himachal pradesh", "jharkhand", "karnataka", "kerala", "madhya pradesh", "maharashtra", "manipur", "meghalaya",
    "mizoram", "nagaland", "odisha", "punjab", "rajasthan", "sikkim", "tamil nadu", "telangana", "tripura",
    "uttar pradesh", "uttarakhand", "west bengal", "india",
}

# A house, building or street, not an area.
ADDRESS = re.compile(r"\d|\b(flat|house|home|apartments?|apts?|residency|society|soc|chs|building|bldg|tower|villa|bungalow|niwas|plot|room|wing|floor|lane|gali|road|rd|street|marg|hostel)\b", re.I)


def area(label: str) -> str:
    """'Road 1, Viman Nagar, Pune, MH, India' becomes 'Pune': only the last named place is kept."""
    parts = [re.sub(r"\s*\d{6}\b", "", p).strip() for p in label.split(",")]
    parts = [p for p in parts if p and p.lower() not in STATES and not re.fullmatch(r"[A-Z]{2}", p) and not ADDRESS.search(p)]
    return parts[-1] if parts else ""  # nothing safe to show


def _place(label: str, ride_label: str) -> str:
    """The ride's own start and end are already public; anywhere else is shown as an area."""
    return ride_label.split(",")[0] if label == ride_label else area(label)


async def passengers(ride_ids: list[str], viewer_id: str, hidden: set[str]) -> dict[str, list[RidePassenger]]:
    """Confirmed passengers for each ride. `hidden` = people blocked by, or blocking, the viewer."""
    out: dict[str, list[RidePassenger]] = {i: [] for i in ride_ids}
    found: list[tuple[str, RidePassenger]] = []
    fields = {"_id": 0, "vehicle_ride_id": 1, "party_size": 1, "host_id": 1, "requester_id": 1, "host_name": 1, "requester_name": 1, "from_ride": 1, "to_ride": 1}
    async for c in db.connections.find({"vehicle_ride_id": {"$in": ride_ids}, "status": "confirmed"}, fields).sort("created_at", 1):
        host_drives = c["to_ride"]["id"] == c["vehicle_ride_id"]
        user_id, name = (c["requester_id"], c["requester_name"]) if host_drives else (c["host_id"], c["host_name"])
        if user_id in hidden:
            continue
        theirs, vehicle = (c["from_ride"], c["to_ride"]) if host_drives else (c["to_ride"], c["from_ride"])
        entry = RidePassenger(
            name=first_name(name), is_me=user_id == viewer_id, seats=c.get("party_size") or 1,
            from_place=_place(theirs["pickup_label"], vehicle["pickup_label"]),
            to_place=_place(theirs["destination_label"], vehicle["destination_label"]),
        )
        out[c["vehicle_ride_id"]].append(entry)
        found.append((user_id, entry))
    ratings = await rating_summaries([u for u, _ in found])
    for user_id, entry in found:
        if user_id in ratings:
            entry.rating, entry.rating_count = ratings[user_id]
    return out


async def tell_others(ride_id: str, user_id: str, title: str) -> None:
    """Tell the other confirmed passengers that `user_id` joined or left. Not across a block."""
    hidden = set(await blocked_ids(user_id))
    async for c in db.connections.find({"vehicle_ride_id": ride_id, "status": "confirmed"}, {"_id": 0, "id": 1, "host_id": 1, "requester_id": 1, "to_ride.id": 1}):
        other = c["requester_id"] if c["to_ride"]["id"] == ride_id else c["host_id"]
        if other != user_id and other not in hidden:
            await notify(other, "confirmed", title, "Open the ride to see who is going.", f"/requests/{c['id']}")
