"""Stars people give to hotels and dhabas in Help on the road, and the page where the team removes fake ones."""

import uuid
from datetime import datetime, timedelta
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from clerk_auth import require_user
from company.access import can
from lib.admin import log, name_of
from lib.db import db
from models.rides import as_utc, utcnow

router = APIRouter(tags=["food"])
MAX_A_DAY = 20  # nobody eats in more places, a fake account might
PlaceId = Annotated[str, StringConstraints(pattern=r"^(node|way|relation)/\d{1,15}$")]


class Find(BaseModel):
    ids: list[PlaceId] = Field(min_length=1, max_length=250)


class Stars(BaseModel):
    average: float
    people: int
    mine: Optional[int] = None


class Give(BaseModel):
    place_id: PlaceId
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    stars: int = Field(ge=1, le=5)


class StarRow(BaseModel):
    id: str
    place_id: str
    place: str
    stars: int
    user_id: str
    person: str
    given_at: datetime


async def _stars(ids: list[str], uid: str) -> dict[str, Stars]:
    groups = await db.food_stars.aggregate([{"$match": {"place_id": {"$in": ids}}}, {"$group": {"_id": "$place_id", "average": {"$avg": "$stars"}, "people": {"$sum": 1}}}]).to_list(len(ids))
    mine = {d["place_id"]: d["stars"] async for d in db.food_stars.find({"user_id": uid, "place_id": {"$in": ids}}, {"_id": 0})}
    return {g["_id"]: Stars(average=round(g["average"], 1), people=g["people"], mine=mine.get(g["_id"])) for g in groups}


@router.post("/food/stars/find", response_model=dict[str, Stars])
async def find_stars(body: Find, user: dict = Depends(require_user)):
    return await _stars(body.ids, user["user_id"])


@router.put("/food/stars", response_model=Stars)
async def give_stars(body: Give, user: dict = Depends(require_user)):
    """One person, one hotel, one answer. Giving again changes it."""
    uid, now = user["user_id"], utcnow()
    known = await db.food_stars.find_one({"user_id": uid, "place_id": body.place_id}, {"_id": 1})
    if not known and await db.food_stars.count_documents({"user_id": uid, "created_at": {"$gt": now - timedelta(days=1)}}) >= MAX_A_DAY:
        raise HTTPException(status_code=429, detail="You gave stars to many places today. Please try again tomorrow.")
    await db.food_stars.update_one(
        {"user_id": uid, "place_id": body.place_id},
        {"$set": {"stars": body.stars, "name": body.name, "given_at": now}, "$setOnInsert": {"id": str(uuid.uuid4()), "created_at": now}},
        upsert=True,
    )
    return (await _stars([body.place_id], uid))[body.place_id]


@router.get("/admin/stars", response_model=list[StarRow])
async def all_stars(user: dict = Depends(can("support:view"))):
    docs = await db.food_stars.find({}, {"_id": 0}).sort("given_at", -1).to_list(100)
    return [StarRow(id=d["id"], place_id=d["place_id"], place=d["name"], stars=d["stars"], user_id=d["user_id"], person=await name_of(d["user_id"]), given_at=as_utc(d["given_at"])) for d in docs]


@router.delete("/admin/stars/{star_id}", status_code=204)
async def remove_stars(star_id: str, user: dict = Depends(can("support:manage"))):
    d = await db.food_stars.find_one_and_delete({"id": star_id})
    if not d:
        raise HTTPException(status_code=404, detail="These stars were removed already")
    await log(user["user_id"], f"Removed a {d['stars']}-star rating by {await name_of(d['user_id'])} for {d['name']}")
