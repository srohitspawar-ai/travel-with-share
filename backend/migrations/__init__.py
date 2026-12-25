"""Database changes, run once each and in order.

Add a file named m0002_what_it_does.py with `async def up(db)`. It must be safe to run twice, because a server can stop
halfway. Runs when the server starts, or by hand with `python manage.py migrate`. The list of finished ones is in `migrations`."""

import importlib
import logging
import pkgutil
from datetime import timedelta

from pymongo.errors import DuplicateKeyError

from lib.db import db
from models.rides import as_utc, utcnow

logger = logging.getLogger(__name__)
STUCK = timedelta(minutes=10)


def names() -> list[str]:
    return sorted(m.name for m in pkgutil.iter_modules(__path__) if m.name.startswith("m0"))


async def _claim(name: str) -> bool:
    """True for the one server that should run it."""
    try:
        await db.migrations.insert_one({"_id": name, "status": "running", "started_at": utcnow()})
        return True
    except DuplicateKeyError:
        row = await db.migrations.find_one({"_id": name})
        if row["status"] == "done" or (row["status"] == "running" and as_utc(row["started_at"]) > utcnow() - STUCK):
            return False
        again = await db.migrations.update_one({"_id": name, "status": row["status"], "started_at": row["started_at"]}, {"$set": {"status": "running", "started_at": utcnow()}})
        return bool(again.modified_count)


async def run_migrations() -> list[str]:
    """Stops at the first one that fails, so a later one never runs on a half-changed database."""
    ran = []
    for name in names():
        if not await _claim(name):
            row = await db.migrations.find_one({"_id": name}, {"status": 1})
            if row["status"] == "done":
                continue
            logger.info("Migration %s is running on another server", name)
            break
        try:
            await importlib.import_module(f"migrations.{name}").up(db)
        except Exception:
            await db.migrations.update_one({"_id": name}, {"$set": {"status": "failed"}})
            logger.exception("Migration %s failed", name)
            break
        await db.migrations.update_one({"_id": name}, {"$set": {"status": "done", "finished_at": utcnow()}})
        logger.info("Migration %s done", name)
        ran.append(name)
    return ran
