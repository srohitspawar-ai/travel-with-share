"""Ride discovery + 'Can I Join You?' + mutual contact consent — two real accounts (Clerk test
users Rohit = publisher, Asha = passenger with NO ride / vehicle / booking). Cleans up after itself."""
import sys; sys.path.insert(0, "/app/backend")
import asyncio, json, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from tests.features4_smoke_helpers import tok, call  # noqa: E402

R, A, V = tok("rohit+clerk_test@example.com"), tok("asha+clerk_test@example.com"), tok("vikram+clerk_test@example.com")
ok = True
def check(name, cond, extra=""):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + name, extra)

IST = ZoneInfo("Asia/Kolkata")
tomorrow = (datetime.now(IST) + timedelta(days=1)).date()
dep = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, 0, tzinfo=IST).astimezone(timezone.utc).isoformat()
PUNE = {"label": "Swargate, Pune", "place_type": "bus_stop", "point": {"lat": 18.5018, "lng": 73.8636}}
MUMBAI = {"label": "Dadar, Mumbai", "place_type": "railway", "point": {"lat": 19.0178, "lng": 72.8478}}
LONAVALA = {"label": "Lonavala", "place_type": "other", "point": {"lat": 18.7546, "lng": 73.4062}}

s, ride = call("POST", "/rides", R, {"owner_name": "Rohit", "participation": "own_car", "mode": "own_car", "seats_total": 3,
                                    "fuel_cost_per_km": 8, "departure_at": dep, "pickup": PUNE, "destination": MUMBAI,
                                    "preferences": {"dest_radius_m": 5000, "pickup_radius_m": 5000, "max_detour_km": 5, "time_window_min": 120}})
check("publisher creates Pune -> Mumbai own-car ride", s == 201, f"{s} route {ride.get('route', {}).get('distance_km')} km ({ride.get('route', {}).get('source')})")
rid = ride["id"]
conn_ids: list[str] = []
try:
    def search(t, f, to, **kw):
        q = {"from_lat": f["point"]["lat"], "from_lng": f["point"]["lng"], "to_lat": to["point"]["lat"], "to_lng": to["point"]["lng"], **kw}
        return call("GET", "/rides/search?" + urllib.parse.urlencode(q), t)
    check("search without sign-in is refused", search(None, PUNE, MUMBAI)[0] == 401)
    s, res = search(A, PUNE, MUMBAI, date=tomorrow.isoformat())
    hit = next((r for r in res if r["ride"]["id"] == rid), None) if s == 200 else None
    check("passenger (no ride, no vehicle) finds it: Pune -> Mumbai, tomorrow", hit, f"{s} cost/seat ₹{hit and hit['share_cost_per_seat']} ({hit and hit['cost_basis']}) seats {hit and hit['ride']['seats_available']} driver {hit and hit['ride']['owner_name']}")
    s, res = search(A, LONAVALA, MUMBAI)
    hit2 = next((r for r in res if r["ride"]["id"] == rid), None)
    check("similar route: Lonavala -> Mumbai finds it ON THE WAY", hit2 and hit2["on_the_way"], f"from_km {hit2 and hit2['from_km']}")
    check("opposite direction Mumbai -> Pune does NOT match", not any(r["ride"]["id"] == rid for r in search(A, MUMBAI, PUNE)[1]))
    check("other date does NOT match", not any(r["ride"]["id"] == rid for r in search(A, PUNE, MUMBAI, date=(tomorrow + timedelta(days=3)).isoformat())[1]))
    check("publisher does not see own ride in search", not any(r["ride"]["id"] == rid for r in search(R, PUNE, MUMBAI)[1]))
    check("asking for more seats than available -> no result", not any(r["ride"]["id"] == rid for r in search(A, PUNE, MUMBAI, seats=4)[1]))

    s, conn = call("POST", "/connections/interest", A, {"to_ride_id": rid, "owner_name": "Asha", "message": "Can I join you from Lonavala?", "pickup": LONAVALA, "destination": MUMBAI, "seats": 2})
    check("'Can I Join You?' sends join request", s == 201 and conn["status"] == "pending", f"{s} {conn.get('detail', '')}")
    cid = conn["id"]; conn_ids.append(cid)
    check("join request keeps the passenger's own pickup + seats", conn["from_ride"]["pickup_label"] == "Lonavala" and conn["from_ride"]["seats_total"] == 2)
    check("duplicate request refused", call("POST", "/connections/interest", A, {"to_ride_id": rid, "owner_name": "Asha", "from_ride_id": conn["from_ride"]["id"]})[0] == 409)
    s, nl = call("GET", "/notifications", R)
    check("publisher gets a notification", any(n["link"] == f"/requests/{cid}" for n in nl["items"]), nl["items"][0]["title"] if nl["items"] else "")
    check("chat blocked before acceptance", call("POST", f"/connections/{cid}/messages", A, {"text": "hi"})[0] in (403, 409))
    check("contact sharing blocked before acceptance", call("PUT", f"/connections/{cid}/contact", A, {"phone": "+91 98765 43210"})[0] == 409)
    check("passenger cannot accept own request", call("POST", f"/connections/{cid}/accept", A)[0] in (403, 404))
    check("stranger cannot see the request", call("GET", f"/connections/{cid}", V)[0] == 404)
    s, c = call("POST", f"/connections/{cid}/accept", R)
    check("publisher accepts", s == 200 and c["status"] == "accepted")
    check("passenger notified of acceptance", any(n["link"] == f"/requests/{cid}" for n in call("GET", "/notifications", A)[1]["items"]))
    s1, _ = call("POST", f"/connections/{cid}/messages", A, {"text": "Thanks! I'll be at Lonavala bus stand."})
    s2, _ = call("POST", f"/connections/{cid}/messages", R, {"text": "Great, see you at 10:15."})
    s, msgs = call("GET", f"/connections/{cid}/messages", A)
    check("chat both ways after acceptance", s1 == 201 and s2 == 201 and len(msgs) == 2, [m["sender_name"] for m in msgs])
    check("invalid phone rejected", call("PUT", f"/connections/{cid}/contact", A, {"phone": "abc-not-a-phone"})[0] == 422)
    s, st = call("PUT", f"/connections/{cid}/contact", A, {"phone": "+91 98765 43210"})
    check("passenger consents -> numbers still hidden", s == 200 and st["my_consent"] and not st["contacts"])
    s, st = call("GET", f"/connections/{cid}/contact", R)
    check("publisher sees only that the passenger agreed (no number)", st["other_consented"] and not st["contacts"] and "98765" not in json.dumps(st))
    s, st = call("PUT", f"/connections/{cid}/contact", R, {"phone": "+91 91234 56789"})
    check("both consent -> both numbers visible", len(st["contacts"]) == 2, [c["phone"] for c in st["contacts"]])
    check("stranger cannot read contacts", call("GET", f"/connections/{cid}/contact", V)[0] == 404)
    check("numbers never appear in the request itself", "98765" not in json.dumps(call("GET", f"/connections/{cid}", R)[1]))
    s, st = call("DELETE", f"/connections/{cid}/contact", A)
    s, st2 = call("GET", f"/connections/{cid}/contact", R)
    check("passenger withdraws -> numbers hidden again", not st2["contacts"] and not st2["other_consented"])
finally:
    async def clean():
        from lib.db import db
        ids = [rid] + [d["from_ride"]["id"] for d in await db.connections.find({"id": {"$in": conn_ids}}, {"_id": 0, "from_ride.id": 1}).to_list(10)]
        await db.contact_offers.delete_many({"connection_id": {"$in": conn_ids}})
        await db.messages.delete_many({"connection_id": {"$in": conn_ids}})
        await db.notifications.delete_many({"link": {"$in": [f"/requests/{c}" for c in conn_ids]}})
        await db.connections.delete_many({"id": {"$in": conn_ids}})
        await db.rides.delete_many({"id": {"$in": ids}})
        print("test data cleaned:", len(ids), "rides,", len(conn_ids), "requests")
    asyncio.run(clean())
print("ALL PASS" if ok else "SOME FAILED")
