"""Live chat: at once, seen, one alert, nothing twice."""

import asyncio
import time
import uuid

import pytest

from lib import chat
from models.rides import ChatMessageCreate
from tests.fake_app import run

LINK = "/requests/c1"


def send(text, who="a", to="b", **more):
    return chat.say("c1", who, who.title(), ChatMessageCreate(text=text, **more), text, to, text, LINK)


async def on_screen(who):
    """The phone shows the chat and asks for news."""
    state = await chat.read_chat("c1", who, LINK)
    waiting = asyncio.create_task(chat.read_chat("c1", who, LINK, state.version))
    await asyncio.sleep(0.05)
    waiting.cancel()


def test_a_message_arrives_at_once(db, monkeypatch):
    monkeypatch.setattr(chat, "LOOK_SECONDS", 5)

    async def go():
        first = await chat.read_chat("c1", "b", LINK)
        waiting = asyncio.create_task(chat.read_chat("c1", "b", LINK, first.version))
        await asyncio.sleep(0.05)
        assert not waiting.done()
        start = time.monotonic()
        await send("I start at 7")
        got = await waiting
        assert time.monotonic() - start < 1 and [m.text for m in got.items] == ["I start at 7"]
        # On its way is not seen: the phone may have been put away. Coming back with the version is.
        assert (await chat.read_chat("c1", "a", LINK)).seen_at is None
        await on_screen("b")
        assert (await chat.read_chat("c1", "a", LINK)).seen_at == got.items[0].created_at

    run(go())
    assert not chat._waiting, "nobody is left in the list"


def test_seen_reaches_the_sender_without_a_new_message(db):
    async def go():
        await send("hello")
        before = await chat.read_chat("c1", "a", LINK)
        waiting = asyncio.create_task(chat.read_chat("c1", "a", LINK, before.version))
        await asyncio.sleep(0.05)
        assert before.seen_at is None and not waiting.done()
        await on_screen("b")
        assert (await asyncio.wait_for(waiting, 1)).seen_at is not None

    run(go())


def test_nothing_new_answers_after_a_while(db, monkeypatch):
    monkeypatch.setattr(chat, "HOLD_SECONDS", 0.1)

    async def go():
        first = await chat.read_chat("c1", "a", LINK)
        assert (await chat.read_chat("c1", "a", LINK, first.version)).version == first.version

    run(go())


def test_one_alert_for_each_chat_and_peek_is_not_seen(db):
    async def go():
        for t in ("one", "two", "three"):
            await send(t)
            await asyncio.sleep(0.003)
        alerts = await db.notifications.find({"user_id": "b"}).to_list(9)
        assert [(a["body"], a["link"]) for a in alerts] == [("three", "/requests/c1?chat=1")]
        peek = await chat.read_chat("c1", "b", LINK, peek=True)
        assert ([m.text for m in peek.items], peek.new) == (["three"], True)
        assert await db.chat_seen.count_documents({}) == 0
        await on_screen("b")
        assert not (await chat.read_chat("c1", "b", LINK, peek=True)).new

    run(go())


def test_sending_again_is_not_a_second_message(db):
    async def go():
        key = str(uuid.uuid4())
        assert (await send("hi", id=key)).id == (await send("hi", id=key)).id == key
        assert await db.messages.count_documents({}) == 1

    run(go())


@pytest.fixture
def ride_chat(db, api):
    side = {"participation": "own_car", "mode": "own_car", "pickup_label": "A", "destination_label": "B", "departure_at": chat.utcnow(), "route_km": 10, "seats_total": 1}
    run(db.connections.insert_one({"id": "k", "host_id": "employee", "requester_id": "customer", "host_name": "Asha", "requester_name": "Rohit", "status": "confirmed", "party_size": 1,
                                   "breakdown": {"dest_distance_km": 0, "pickup_distance_km": 0, "route_overlap_pct": 100, "direction_diff_deg": 0, "detour_km": 0, "departure_gap_min": 0, "drop_order": "", "score": 100},
                                   "from_ride": {**side, "id": "r1", "owner_name": "Rohit"}, "to_ride": {**side, "id": "r2", "owner_name": "Asha"}}))
    for i in ("r1", "r2"):
        run(db.rides.insert_one({"id": i, "status": "full", "deleted_at": None, "departure_at": chat.utcnow(), "route": {"duration_min": 60, "distance_km": 10}}))


def test_only_the_two_people_can_read_it(api, ride_chat):
    assert api("customer", "POST", "/connections/k/messages", {"text": "Hello"}).status_code == 201
    assert api.get("employee", "/connections/k/chat")["items"][0]["text"] == "Hello"
    assert api("support", "GET", "/connections/k/chat").status_code in (403, 404)
    assert api("customer", "POST", "/connections/k/messages", {"text": "x", "id": "not-an-id"}).status_code == 422
