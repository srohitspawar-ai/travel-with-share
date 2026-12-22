"""End-to-end backend flow with two Clerk dev test users. Never prints the secret key."""
import json, os, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

def _dev_secret(name="CLERK_SECRET_KEY"):
    if os.environ.get(name):
        return os.environ[name]
    for line in open("/app/backend/.env"):
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("no clerk key")

SK = _dev_secret()
API = os.environ.get("API", "http://localhost:8001/api")

def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method,
        headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))

def user_token(email):
    try:
        users = bapi(f"/users?email_address={urllib.parse.quote(email)}", method="GET")
    except Exception:
        users = []
    user = users[0] if users else bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})
    session = bapi("/sessions", {"user_id": user["id"]})
    return user["id"], bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 900})["jwt"]

import urllib.parse

def call(method, path, token, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None, method=method,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")

ua, ta = user_token("rohit+clerk_test@example.com")
ub, tb = user_token("asha+clerk_test@example.com")
open("/tmp/tws_tokens.json", "w").write(json.dumps({"a": ta, "b": tb}))
dep = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
dep_b = (datetime.now(timezone.utc) + timedelta(hours=3, minutes=20)).isoformat()

airport = {"lat": 13.1986, "lng": 77.7066}
ride_a = {"owner_name": "Rohit", "mode": "uber", "booked_fare": 950, "seats_total": 2, "departure_at": dep,
    "pickup": {"label": "Kempegowda International Airport", "place_type": "airport", "point": airport},
    "destination": {"label": "MG Road, Bengaluru", "place_type": "office", "point": {"lat": 12.9756, "lng": 77.6050}},
    "preferences": {"dest_radius_m": 3000, "pickup_radius_m": 1000, "max_detour_km": 5, "time_window_min": 60}}
ride_b = {"owner_name": "Asha", "mode": "own_car", "fuel_cost_per_km": 8, "seats_total": 1, "departure_at": dep_b,
    "pickup": {"label": "KIA Terminal 2", "place_type": "airport", "point": {"lat": 13.1990, "lng": 77.7100}},
    "destination": {"label": "Brigade Road", "place_type": "other", "point": {"lat": 12.9716, "lng": 77.6070}},
    "preferences": {"dest_radius_m": 2000, "pickup_radius_m": 1000, "max_detour_km": 5, "time_window_min": 60}}

s, A = call("POST", "/rides", ta, ride_a); print("create A", s, A.get("route", {}).get("source"), A.get("route", {}).get("distance_km"))
s, B = call("POST", "/rides", tb, ride_b); print("create B", s, B.get("route", {}).get("source"))
s, bad = call("POST", "/rides", ta, {**ride_a, "mode": "ola", "booked_fare": None}); print("negative: cab w/o fare", s)

s, m = call("GET", f"/rides/{A['id']}/matches", ta); print("matches A", s, [(x["ride"]["owner_name"], x["breakdown"]["score"], x["breakdown"]["route_overlap_pct"], x["breakdown"]["detour_km"]) for x in m])
s, m_small = call("GET", f"/rides/{A['id']}/matches?dest_radius_m=100", ta); print("matches A @100m dest radius", s, len(m_small))
s, _ = call("GET", f"/rides/{A['id']}/matches", tb); print("B reading A's matches ->", s)

s, C = call("POST", "/connections", ta, {"from_ride_id": A["id"], "to_ride_id": B["id"], "message": "Landing 10:40, happy to share"}); print("request", s, C.get("status"))
s, dup = call("POST", "/connections", ta, {"from_ride_id": A["id"], "to_ride_id": B["id"]}); print("dup request", s)
s, inc = call("GET", "/connections?box=incoming", tb); print("B incoming", s, len(inc))
s, x = call("POST", f"/connections/{C['id']}/accept", ta); print("requester accepting ->", s)
s, C2 = call("POST", f"/connections/{C['id']}/accept", tb); print("host accept", s, C2.get("status"))
fare = {"input": {"mode": "own_car", "trip_distance_km": B["route"]["distance_km"], "fuel_cost_per_km": 8, "tolls": 110,
    "extra_distance_km": 1.2, "extra_rate_per_km": 12, "split_method": "distance",
    "passengers": [{"name": "Asha", "distance_km": B["route"]["distance_km"]}, {"name": "Rohit", "distance_km": A["route"]["distance_km"], "pays_detour": True}]}}
s, C3 = call("POST", f"/connections/{C['id']}/fare", tb, fare); print("host proposes", s, C3.get("fare_proposal", {}).get("result", {}).get("total"), C3.get("fare_agreed_by") == [ub])
s, x = call("POST", f"/connections/{C['id']}/fare/agree", tb); print("proposer agreeing again ->", s)
s, C4 = call("POST", f"/connections/{C['id']}/fare/agree", ta); print("requester agrees", s, C4.get("status"))
s, Bnow = call("GET", f"/rides/{B['id']}", ta); print("B after confirm: seats", Bnow["seats_available"], "status", Bnow["status"])
s, ob = call("GET", "/rides/open", ta); print("open rides for A (B full -> hidden)", s, len(ob))
