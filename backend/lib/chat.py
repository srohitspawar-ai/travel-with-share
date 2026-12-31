"""Live chat for rides and parcels. The phone asks for news and the answer waits until there is some, so a message
arrives at once. This works through every proxy; it needs no socket."""

import asyncio
import time
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Optional

from pydantic import BaseModel

from lib.db import db
from lib.notify import notify
from models.rides import ChatMessage, ChatMessageCreate, as_utc, utcnow

HOLD_SECONDS = 20  # shorter than any proxy's patience
ALERT_LAG = timedelta(seconds=5)  # the alert is written just after its message
LOOK_SECONDS = 4  # a second server process cannot wake this one, so look again now and then
_waiting: dict[str, set[asyncio.Event]] = defaultdict(set)


class ChatState(BaseModel):
    items: list[ChatMessage]
    seen_at: Optional[datetime] = None  # the other person has seen everything up to here
    version: str  # sent back by the phone: "tell me when it is not this any more"
    new: bool = False


def links(link: str) -> list[str]:
    return [link, f"{link}?chat=1"]


def _wake(chat_id: str) -> None:
    for event in _waiting.get(chat_id, ()):
        event.set()


async def _look(chat_id: str, user_id: str) -> tuple[str, Optional[datetime]]:
    last = await db.messages.find_one({"connection_id": chat_id}, {"_id": 0, "id": 1}, sort=[("created_at", -1)])
    seen = await db.chat_seen.find_one({"chat_id": chat_id, "user_id": {"$ne": user_id}}, {"_id": 0, "at": 1})
    at = as_utc(seen["at"]) if seen else None
    return f"{last['id'] if last else ''}|{at.isoformat() if at else ''}", at


async def _wait(chat_id: str, user_id: str, version: str) -> None:
    event, end = asyncio.Event(), time.monotonic() + HOLD_SECONDS
    _waiting[chat_id].add(event)
    try:
        while (left := end - time.monotonic()) > 0:
            event.clear()  # before looking, so a message that comes meanwhile is not missed
            if (await _look(chat_id, user_id))[0] != version:
                return
            try:
                await asyncio.wait_for(event.wait(), min(LOOK_SECONDS, left))
            except asyncio.TimeoutError:
                pass
    finally:
        _waiting[chat_id].discard(event)
        if not _waiting[chat_id]:
            del _waiting[chat_id]


async def _seen(chat_id: str, user_id: str, last_id: str, alerts: dict) -> None:
    last = await db.messages.find_one({"id": last_id, "connection_id": chat_id}, {"_id": 0, "created_at": 1, "sender_id": 1}) if last_id else None
    if not last:
        return
    mine = await db.chat_seen.find_one({"chat_id": chat_id, "user_id": user_id}, {"_id": 0, "at": 1})
    if mine and as_utc(mine["at"]) >= as_utc(last["created_at"]):
        return
    await db.chat_seen.update_one({"chat_id": chat_id, "user_id": user_id}, {"$set": {"at": last["created_at"]}}, upsert=True)
    await db.notifications.update_many(alerts | {"created_at": {"$lte": last["created_at"] + ALERT_LAG}}, {"$set": {"read": True, "read_at": utcnow()}})
    if last["sender_id"] != user_id:
        _wake(chat_id)


async def read_chat(chat_id: str, user_id: str, link: str, version: str = "", peek: bool = False) -> ChatState:
    """`peek`: only the newest message, for the box on the ride page. It does not count as seen."""
    alerts = {"user_id": user_id, "kind": "message", "link": {"$in": links(link)}, "read": False}
    if version and not peek:
        # Coming back with a version means that it is on the screen. An answer that is only on its way is not "seen".
        await _seen(chat_id, user_id, version.split("|")[0], alerts)
        await _wait(chat_id, user_id, version)
    now, seen_at = await _look(chat_id, user_id)
    if peek:
        docs = await db.messages.find({"connection_id": chat_id}, {"_id": 0}).sort("created_at", -1).limit(1).to_list(1)
        return ChatState(items=[ChatMessage(**d) for d in docs], seen_at=seen_at, version=now, new=await db.notifications.count_documents(alerts) > 0)
    docs = (await db.messages.find({"connection_id": chat_id}, {"_id": 0}).sort("created_at", -1).limit(500).to_list(500))[::-1]
    return ChatState(items=[ChatMessage(**d) for d in docs], seen_at=seen_at, version=now)


async def say(chat_id: str, sender_id: str, name: str, body: ChatMessageCreate, text: str, to: str, alert: str, link: str) -> ChatMessage:
    if body.id:  # the phone was not sure that it arrived and sends it again
        old = await db.messages.find_one({"id": body.id, "connection_id": chat_id, "sender_id": sender_id}, {"_id": 0})
        if old:
            return ChatMessage(**old)
    msg = ChatMessage(connection_id=chat_id, sender_id=sender_id, sender_name=name, text=text, **({"id": body.id} if body.id else {}))
    await db.messages.insert_one(msg.model_dump())
    _wake(chat_id)
    # One alert for each chat, with the newest message, not one for each message.
    await db.notifications.delete_many({"user_id": to, "kind": "message", "link": {"$in": links(link)}, "read": False})
    await notify(to, "message", f"Message from {name}", alert, f"{link}?chat=1")
    return msg
