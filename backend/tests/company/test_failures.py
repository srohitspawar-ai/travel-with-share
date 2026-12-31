"""When something breaks the log says so, once, without private details."""

import asyncio
import logging

import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pymongo.errors import ServerSelectionTimeoutError

import clerk_auth
import server
from lib.failures import HoldRepeats
from routers import client_errors, push
from tests.company.conftest import run


@pytest.fixture
def log(caplog):
    caplog.set_level(logging.INFO)
    return lambda: [r.getMessage() for r in caplog.records if r.name not in ("httpx", "httpx2", "asyncio")]


def test_a_crash_has_a_code_and_no_private_address(api, log, monkeypatch):
    def broken(*_a, **_k):
        raise KeyError("secret-thing")

    monkeypatch.setattr("routers.rides.get_ride_or_404", broken)
    client = TestClient(server.app, raise_server_exceptions=False)
    r = client.get("/api/rides/private-id-77/public", headers={"x-user": "customer"})
    assert r.status_code == 500
    code = r.json()["detail"].split()[-1]
    (line,) = [m for m in log() if m.startswith("CRASH")]
    assert line == f"CRASH code={code} GET /rides/{{ride_id}}/public: KeyError"


def test_a_broken_service_is_logged_but_a_normal_no_is_not(api, log, monkeypatch):
    async def down(*_a, **_k):
        raise ValueError("internal words")

    monkeypatch.setattr("routers.geo.search_places", down)
    r = api("customer", "GET", "/geo/search?q=my-home-address")
    assert r.status_code == 503 and "internal words" not in r.text
    assert any(m.startswith("FAILED 503 GET /geo/search") for m in log()) and "Place search has a bug" in log()
    assert not any("my-home-address" in m for m in log())
    before = len(log())
    assert api("customer", "GET", "/rides/not-there").status_code == 404
    assert len(log()) == before


def test_login_service_down_is_not_called_a_bad_login(monkeypatch):
    class Down:
        def get_signing_key_from_jwt(self, _t):
            raise jwt.PyJWKClientConnectionError("no answer")

    monkeypatch.setattr(clerk_auth, "_jwks_client", lambda _k: Down())
    with pytest.raises(HTTPException) as e:
        clerk_auth.verify_session_token("a.b.c")
    assert e.value.status_code == 503


def test_expo_refusal_says_why(db, log, monkeypatch):
    class Answer:
        status_code = 200

        def json(self):
            return {"data": [{"status": "error", "details": {"error": "InvalidCredentials"}}, {"status": "error", "details": {"error": "DeviceNotRegistered"}}, {"status": "ok"}]}

    async def post(*_a, **_k):
        return Answer()

    monkeypatch.setattr(push.httpx.AsyncClient, "post", post)
    run(db.push_tokens.insert_many([{"token": t, "user_id": "u"} for t in ("a", "b", "c")]))
    run(push._send_expo(["u"], {"title": "t", "message": "m"}))
    assert [m for m in log() if "PHONE" in m] == ["PHONE ALERT refused by Expo: InvalidCredentials"]
    assert [t["token"] for t in run(db.push_tokens.find({"disabled": True}).to_list(9))] == ["b"]


def test_database_down_at_start_is_said_and_tried_again(log, monkeypatch):
    calls = []

    class Admin:
        async def command(self, _c):
            calls.append(1)
            if len(calls) == 1:
                raise ServerSelectionTimeoutError("cluster-address")

    async def nothing(*_a):
        return None

    monkeypatch.setattr(server, "client", type("C", (), {"admin": Admin()}))
    monkeypatch.setattr(server, "ensure_indexes", nothing)
    monkeypatch.setattr(server, "run_migrations", nothing)
    monkeypatch.setattr(server.asyncio, "sleep", nothing)
    asyncio.run(server.prepare_database())
    lines = [m for m in log() if m.startswith(("DATABASE", "Server"))]
    assert len(calls) == 2 and lines[0].startswith("DATABASE not reachable") and lines[1].startswith("Server started")
    assert "cluster-address" not in lines[0]


def test_a_page_crash_is_clean_and_limited(api, log):
    client_errors._recent.clear()
    for _ in range(15):
        assert api("customer", "POST", "/client-errors", {"page": "/track/aB9-secret_token?x=1", "error": "TypeError: a\nFAKE LINE", "part": "at FindRide"}).status_code == 204
    lines = [m for m in log() if m.startswith("PAGE CRASH")]
    assert len(lines) == 10 and lines[0] == "PAGE CRASH /track/:id: TypeError: a FAKE LINE (in at FindRide)"
    assert api("customer", "POST", "/client-errors", {"page": "/", "error": "x" * 301}).status_code == 422


def test_repeats_are_held_and_counted(monkeypatch):
    now = [100.0]
    monkeypatch.setattr("lib.failures.time.monotonic", lambda: now[0])
    hold = HoldRepeats()
    say = lambda level=logging.WARNING: logging.LogRecord("x", level, "", 0, "map %s", ("down",), None)  # noqa: E731
    assert [hold.filter(say()) for _ in range(4)] == [True, False, False, False]
    assert hold.filter(say(logging.INFO)) and hold.filter(say(logging.INFO))
    now[0] += 61
    again = say()
    assert hold.filter(again) and again.getMessage() == "map down (and 3 more times before)"
