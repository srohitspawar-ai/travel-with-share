"""The real app with an in-memory database. Sign-in is replaced: the `x-user` header says who is asking."""

import asyncio
import os

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "tws_test")

import motor.motor_asyncio  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

motor.motor_asyncio.AsyncIOMotorClient = lambda *a, **k: AsyncMongoMockClient(tz_aware=k.get("tz_aware", False))

import pytest  # noqa: E402
from fastapi import Request  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import server  # noqa: E402
from clerk_auth import require_user  # noqa: E402
from lib.db import db as database  # noqa: E402
from lib.db import ensure_indexes  # noqa: E402
from migrations import run_migrations  # noqa: E402

ROLES = ("cofounder", "admin", "hr", "support", "checker", "operations", "employee")


def _who(request: Request) -> dict:
    return {"user_id": request.headers["x-user"]}


def run(coroutine):
    return asyncio.run(coroutine)


class Api:
    def __init__(self) -> None:
        self.client = TestClient(server.app)  # without `with`: startup jobs are run by the fixture

    def __call__(self, who: str, method: str, path: str, json=None):
        return self.client.request(method, "/api" + path, json=json, headers={"x-user": who})

    def get(self, who: str, path: str):
        r = self(who, "GET", path)
        assert r.status_code == 200, (path, r.status_code, r.text)
        return r.json()


@pytest.fixture
def db():
    async def empty():
        for name in await database.list_collection_names():
            await database.drop_collection(name)

    run(empty())
    return database


@pytest.fixture
def api(db):
    """A company with a CEO, one person in each role, and one customer."""

    async def fill():
        await db.users.insert_one({"user_id": "ceo", "email": "ceo@x.com", "is_admin": True, "staff_name": "Ceo"})
        await db.users.insert_many([{"user_id": r, "email": f"{r}@x.com", "admin_role": r, "staff_name": r.title()} for r in ROLES])
        await db.users.insert_one({"user_id": "customer", "email": "customer@x.com", "name": "Customer"})
        await ensure_indexes()
        await run_migrations()

    run(fill())
    server.app.dependency_overrides[require_user] = _who
    yield Api()
    server.app.dependency_overrides.clear()
