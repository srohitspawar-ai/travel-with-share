"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
# tz_aware: dates come back marked as UTC. Without it the website reads them as local time (5:30 off in India).
client = AsyncIOMotorClient(mongo_url, tz_aware=True)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "rides": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("pickup_geo", GEOSPHERE)], name="pickup_geo"),
        IndexModel([("destination_geo", GEOSPHERE)], name="destination_geo"),
        IndexModel([("status", ASCENDING), ("departure_at", ASCENDING)], name="status_departure"),
        IndexModel([("status", ASCENDING), ("visible_from", ASCENDING)], name="status_visible"),
        IndexModel([("owner_id", ASCENDING), ("departure_at", DESCENDING)], name="owner_departure"),
    ],
    "reports": [IndexModel([("created_at", DESCENDING)], name="newest"), IndexModel([("reported_id", ASCENDING)], name="reported")],
    "employees": [IndexModel([("user_id", ASCENDING)], name="user", unique=True), IndexModel([("code", ASCENDING)], name="code", unique=True), IndexModel([("manager_id", ASCENDING)], name="manager"), IndexModel([("department_id", ASCENDING), ("status", ASCENDING)], name="department_status")],
    "departments": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("name", ASCENDING)], name="name", unique=True)],
    "teams": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("department_id", ASCENDING), ("name", ASCENDING)], name="department_name", unique=True)],
    "roles": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "access_overrides": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("user_id", ASCENDING), ("permission", ASCENDING)], name="user_permission", unique=True)],
    "attendance": [IndexModel([("user_id", ASCENDING), ("day", ASCENDING)], name="user_day", unique=True)],
    "work_requests": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("key", ASCENDING)], name="key", unique=True),  # stops the same leave being sent twice by a double tap
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_newest"),
        IndexModel([("status", ASCENDING), ("due_at", ASCENDING)], name="status_due"),
        IndexModel([("slots.user_ids", ASCENDING), ("status", ASCENDING)], name="waiting_for"),
        IndexModel([("kind", ASCENDING), ("dates", ASCENDING)], name="kind_dates"),
    ],
    "projects": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("lead_id", ASCENDING)], name="lead"), IndexModel([("member_ids", ASCENDING)], name="members")],
    "work_tasks": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("project_id", ASCENDING)], name="project"),
        IndexModel([("person_id", ASCENDING), ("status", ASCENDING), ("due", ASCENDING)], name="person_status_due"),
        IndexModel([("created_by", ASCENDING), ("status", ASCENDING)], name="created_by_status"),
    ],
    "approval_steps": [IndexModel([("kind", ASCENDING)], name="kind", unique=True)],
    "approval_away": [IndexModel([("user_id", ASCENDING)], name="user", unique=True), IndexModel([("to", ASCENDING)], name="to")],
    "food_stars": [
        IndexModel([("place_id", ASCENDING), ("user_id", ASCENDING)], name="place_user", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_newest"),
        IndexModel([("given_at", DESCENDING)], name="newest"),
    ],
    "help_messages": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("status", ASCENDING), ("created_at", ASCENDING)], name="status_created"), IndexModel([("user_id", ASCENDING)], name="user")],
    "admin_invites": [IndexModel([("token", ASCENDING)], name="token", unique=True), IndexModel([("expires_at", ASCENDING)], name="expires", expireAfterSeconds=0)],
    "admin_log": [IndexModel([("about", ASCENDING), ("created_at", DESCENDING)], name="about_newest"), IndexModel([("created_at", DESCENDING)], name="newest")],
    "users": [
        IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
        IndexModel([("clerk_id", ASCENDING)], name="clerk_id", unique=True, partialFilterExpression={"clerk_id": {"$type": "string"}}),
        IndexModel([("email", ASCENDING)], name="email", unique=True, partialFilterExpression={"email": {"$type": "string"}}),
    ],
    "user_sessions": [
        IndexModel([("session_token", ASCENDING)], name="session_token", unique=True),
        IndexModel([("user_id", ASCENDING)], name="user_id"),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "profiles": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "ratings": [
        IndexModel([("ratee_id", ASCENDING)], name="ratee"),
        IndexModel([("connection_id", ASCENDING), ("rater_id", ASCENDING)], name="one_per_rater", unique=True),
    ],
    "ride_alerts": [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("pickup.point.lat", ASCENDING)], name="pickup_lat"),
        IndexModel([("expires_at", ASCENDING)], name="over_ttl", expireAfterSeconds=0),
    ],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
    "chat_seen": [IndexModel([("chat_id", ASCENDING), ("user_id", ASCENDING)], name="chat_user", unique=True), IndexModel([("user_id", ASCENDING)], name="user")],
    "messages": [IndexModel([("connection_id", ASCENDING), ("created_at", ASCENDING)], name="conn_created"), IndexModel([("id", ASCENDING)], name="id")],
    "push_tokens": [IndexModel([("token", ASCENDING)], name="token", unique=True), IndexModel([("user_id", ASCENDING)], name="user")],
    "contact_offers": [IndexModel([("connection_id", ASCENDING), ("user_id", ASCENDING)], name="conn_user", unique=True)],
    "live_locations": [
        IndexModel([("connection_id", ASCENDING), ("user_id", ASCENDING)], name="conn_user", unique=True),
        IndexModel([("updated_at", ASCENDING)], name="stale_ttl", expireAfterSeconds=3600),  # positions are not kept
    ],
    "goods_carriers": [IndexModel([("user_id", ASCENDING)], name="user", unique=True)],
    "goods_trips": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("status", ASCENDING), ("departure_at", ASCENDING)], name="status_departure"), IndexModel([("carrier_id", ASCENDING), ("departure_at", DESCENDING)], name="carrier_departure")],
    "parcels": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("sender_id", ASCENDING), ("created_at", DESCENDING)], name="sender"),
        IndexModel([("carrier_id", ASCENDING), ("created_at", DESCENDING)], name="carrier"),
        IndexModel([("trip_id", ASCENDING), ("status", ASCENDING)], name="trip_status"),
        IndexModel([("departure_at", ASCENDING)], name="departure"),  # finds old photos
    ],
    "ride_codes": [IndexModel([("connection_id", ASCENDING)], name="conn", unique=True)],
    "trip_shares": [
        IndexModel([("token", ASCENDING)], name="token", unique=True),
        IndexModel([("created_at", ASCENDING)], name="expires", expireAfterSeconds=86400),
    ],
    "blocks": [IndexModel([("user_id", ASCENDING), ("blocked_id", ASCENDING)], name="pair", unique=True), IndexModel([("blocked_id", ASCENDING)], name="blocked")],
    "web_push": [IndexModel([("endpoint", ASCENDING)], name="endpoint", unique=True), IndexModel([("user_id", ASCENDING)], name="user")],
    "connections": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("host_id", ASCENDING), ("updated_at", DESCENDING)], name="host_updated"),
        IndexModel([("requester_id", ASCENDING), ("updated_at", DESCENDING)], name="requester_updated"),
        IndexModel([("from_ride.id", ASCENDING), ("status", ASCENDING)], name="from_ride_status"),
        IndexModel([("to_ride.id", ASCENDING), ("status", ASCENDING)], name="to_ride_status"),
        IndexModel([("vehicle_ride_id", ASCENDING), ("status", ASCENDING)], name="vehicle_status"),
    ],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
