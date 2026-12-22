"""Create every MongoDB collection and index used by TRAVEL WITH SHARE.

Uses the real index definitions from backend/lib/db.py (INDEXES + ensure_indexes), so it can
never drift from the app. Safe to run any number of times.

    backend\\.venv\\Scripts\\python.exe database\\init_db.py
"""

import asyncio
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)

from dotenv import load_dotenv  # noqa: E402

load_dotenv(BACKEND / ".env")
if not os.environ.get("MONGO_URL") or not os.environ.get("DB_NAME"):
    sys.exit("Set MONGO_URL and DB_NAME in backend/.env first (see configuration/backend.env.example).")

from lib.db import INDEXES, db, ensure_indexes  # noqa: E402


async def main() -> None:
    existing = set(await db.list_collection_names())
    for name in INDEXES:
        if name not in existing:
            await db.create_collection(name)
            print(f"created collection {name}")
    await ensure_indexes()
    for name in INDEXES:
        idx = await db[name].index_information()
        print(f"{name:15s} indexes: {', '.join(sorted(idx))}")
    print(f"\nDatabase '{os.environ['DB_NAME']}' is ready.")


asyncio.run(main())
