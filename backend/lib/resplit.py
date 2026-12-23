"""Keeps confirmed fares split between everyone currently on the same vehicle ride."""

from lib.db import db
from lib.fare import calculate
from lib.notify import notify
from models.fare import FareInput
from models.rides import utcnow

MAX_PEOPLE = 7  # FareInput limit, including the ride owner


def passenger_names(conn: dict, vehicle_ride_id: str) -> list[dict]:
    """One entry per person travelling on the passenger side of a connection."""
    ride = conn["from_ride"] if conn["to_ride"]["id"] == vehicle_ride_id else conn["to_ride"]
    vehicle = conn["to_ride"] if conn["to_ride"]["id"] == vehicle_ride_id else conn["from_ride"]
    km = min(ride["route_km"], vehicle["route_km"])
    name = ride["owner_name"]
    return [{"name": name if i == 0 else f"{name} +{i}", "distance_km": km} for i in range(conn.get("party_size") or 1)]


async def resplit(vehicle_ride_id: str) -> None:
    """Recalculate every confirmed fare on this vehicle after someone joins or leaves."""
    docs = await db.connections.find({"vehicle_ride_id": vehicle_ride_id, "status": "confirmed"}, {"_id": 0}).to_list(20)
    everyone = [p for d in docs for p in passenger_names(d, vehicle_ride_id)]
    for d in docs:
        proposal = d.get("fare_proposal")
        if not proposal:
            continue
        old = proposal["input"]
        flags = {p["name"]: p for p in old["passengers"]}
        people = [old["passengers"][0]] + [
            {**p, "pays_detour": flags.get(p["name"], {}).get("pays_detour", False), "pays_waiting": flags.get(p["name"], {}).get("pays_waiting", False)}
            for p in everyone
        ]
        inp = FareInput(**{**old, "passengers": people[:MAX_PEOPLE]})
        if [p.name for p in inp.passengers] == [p["name"] for p in old["passengers"]]:
            continue
        result = calculate(inp)
        await db.connections.update_one({"id": d["id"]}, {"$set": {
            "fare_proposal.input": inp.model_dump(), "fare_proposal.result": result.model_dump(), "updated_at": utcnow(),
        }})
        for uid in (d["host_id"], d["requester_id"]):
            await notify(uid, "fare", f"Fare now split between {len(inp.passengers)} people",
                         f"{result.currency} {result.per_person_equal:,.2f} each" if inp.split_method == "equal" else "Open the ride to see your share.",
                         f"/requests/{d['id']}")
