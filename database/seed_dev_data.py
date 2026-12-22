"""Optional sample development data — creates two clearly labelled sample travellers and their
rides THROUGH THE REAL API (so routes, geo fields and matching are computed by the app itself).

The backend must be running (http://localhost:8001). Development only — never run on production.

    backend\\.venv\\Scripts\\python.exe database\\seed_dev_data.py           # create
    backend\\.venv\\Scripts\\python.exe database\\seed_dev_data.py --clean   # remove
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
SAMPLES = [
    ("sample_user_priya", "Sample Priya", "will_book", "uber", (13.1986, 77.7066), {"estimated_fare": 750}),
    ("sample_user_arjun", "Sample Arjun", "join", "none", (13.1990, 77.7090), {}),
]
DEST = {"label": "MG Road, Bengaluru", "place_type": "office", "point": {"lat": 12.9756, "lng": 77.6050}}


async def clean() -> None:
    ids = [s[0] for s in SAMPLES]
    await db.rides.delete_many({"owner_id": {"$in": ids}})
    await db.connections.delete_many({"$or": [{"host_id": {"$in": ids}}, {"requester_id": {"$in": ids}}]})
    await db.user_sessions.delete_many({"user_id": {"$in": ids}})
    await db.users.delete_many({"user_id": {"$in": ids}})
    print("sample data removed")


async def seed() -> None:
    now = datetime.now(timezone.utc)
    dep = (now + timedelta(hours=3)).isoformat()
    async with httpx.AsyncClient(timeout=60) as http:
        for uid, name, part, mode, (lat, lng), extra in SAMPLES:
            token = f"dev-seed-{uid}"
            await db.users.update_one({"user_id": uid}, {"$set": {"user_id": uid, "name": name}}, upsert=True)
            await db.user_sessions.update_one(
                {"session_token": token},
                {"$set": {"session_token": token, "user_id": uid, "expires_at": now + timedelta(days=1), "created_at": now}},
                upsert=True,
            )
            body = {
                "owner_name": name, "participation": part, "mode": mode, "seats_total": 2 if part != "join" else 1,
                "departure_at": dep, "currency": "INR",
                "pickup": {"label": "Kempegowda International Airport (sample)", "place_type": "airport", "point": {"lat": lat, "lng": lng}},
                "destination": DEST,
                "preferences": {"dest_radius_m": 3000, "pickup_radius_m": 1500, "max_detour_km": 5, "time_window_min": 60},
                **extra,
            }
            r = await http.post(f"{API}/rides", json=body, headers={"Authorization": f"Bearer {token}"})
            print(name, "->", r.status_code, r.json().get("id") if r.status_code < 300 else r.text[:200])


asyncio.run(clean() if "--clean" in sys.argv else seed())
