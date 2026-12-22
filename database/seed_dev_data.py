"""Optional sample development data: two clearly labelled sample publishers and their Pune -> Mumbai
rides, created THROUGH THE REAL API (routes, geo fields and costs are computed by the app).
Search "Pune" -> "Mumbai" on the website to find them. Development only.

    backend\\.venv\\Scripts\\python.exe database\\seed_dev_data.py           # create
    backend\\.venv\\Scripts\\python.exe database\\seed_dev_data.py --clean   # remove only these samples
"""

import asyncio
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)
from dotenv import load_dotenv  # noqa: E402

load_dotenv(BACKEND / ".env")
from lib.db import db  # noqa: E402

API = os.environ.get("SEED_API_URL", "http://localhost:8001/api")
PUNE = {"label": "Swargate, Pune (sample)", "place_type": "bus_stop", "point": {"lat": 18.5018, "lng": 73.8636}}
MUMBAI = {"label": "Dadar, Mumbai (sample)", "place_type": "railway", "point": {"lat": 19.0178, "lng": 72.8478}}
SAMPLES = [
    ("sample_user_priya", "Sample Priya", {"participation": "own_car", "mode": "own_car", "seats_total": 3, "fuel_cost_per_km": 8}),
    ("sample_user_arjun", "Sample Arjun", {"participation": "booked", "mode": "uber", "seats_total": 2, "booked_fare": 2400}),
]


async def clean() -> None:
    ids = [s[0] for s in SAMPLES]
    await db.rides.delete_many({"owner_id": {"$in": ids}})
    await db.user_sessions.delete_many({"user_id": {"$in": ids}})
    await db.users.delete_many({"user_id": {"$in": ids}})
    print("sample data removed")


async def seed() -> None:
    now = datetime.now(timezone.utc)
    async with httpx.AsyncClient(timeout=60) as http:
        for i, (uid, name, ride) in enumerate(SAMPLES):
            token = f"dev-seed-{uid}"
            await db.users.update_one({"user_id": uid}, {"$set": {"user_id": uid, "name": name}}, upsert=True)
            await db.user_sessions.update_one(
                {"session_token": token},
                {"$set": {"session_token": token, "user_id": uid, "expires_at": now + timedelta(days=1), "created_at": now}},
                upsert=True,
            )
            body = {"owner_name": name, "departure_at": (now + timedelta(hours=20 + i * 3)).isoformat(), "currency": "INR",
                    "pickup": PUNE, "destination": MUMBAI, **ride,
                    "preferences": {"dest_radius_m": 5000, "pickup_radius_m": 5000, "max_detour_km": 5, "time_window_min": 120}}
            r = await http.post(f"{API}/rides", json=body, headers={"Authorization": f"Bearer {token}"})
            print(name, "->", r.status_code, r.json().get("id") if r.status_code < 300 else r.text[:200])


asyncio.run(clean() if "--clean" in sys.argv else seed())
