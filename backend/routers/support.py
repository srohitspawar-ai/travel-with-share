"""Customers write to the support team here and read the answer. The team answers in company/admin_routes.py."""

import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from clerk_auth import require_user
from company.access import tell_who_can
from lib.admin import name_of
from lib.db import db
from models.rides import as_utc, utcnow

router = APIRouter(prefix="/support", tags=["support"])
MAX_WAITING = 3


class HelpCreate(BaseModel):
    text: str = Field(min_length=5, max_length=1000)


class MyHelp(BaseModel):
    id: str
    text: str
    created_at: datetime
    reply: Optional[str] = None


@router.get("/messages", response_model=list[MyHelp])
async def mine(user: dict = Depends(require_user)):
    docs = await db.help_messages.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(20)
    return [MyHelp(**{**d, "created_at": as_utc(d["created_at"])}) for d in docs]


@router.post("/messages", response_model=MyHelp, status_code=201)
async def ask(body: HelpCreate, user: dict = Depends(require_user)):
    uid, text = user["user_id"], body.text.strip()
    if len(text) < 5:
        raise HTTPException(status_code=422, detail="Write what happened")
    if await db.help_messages.count_documents({"user_id": uid, "status": "open"}) >= MAX_WAITING:
        raise HTTPException(status_code=409, detail="You already have 3 messages waiting. Please wait for our answer.")
    doc = {"id": str(uuid.uuid4()), "user_id": uid, "text": text, "status": "open", "created_at": utcnow()}
    await db.help_messages.insert_one(dict(doc))
    await tell_who_can("support:view", f"{await name_of(uid)} needs help", text, "/admin/help")
    return MyHelp(**doc)
