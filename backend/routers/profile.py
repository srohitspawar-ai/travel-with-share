"""Traveller profile (self-declared gender for women-only rides) and rating summaries."""

from fastapi import APIRouter, Depends

from clerk_auth import require_user
from lib.db import db
from lib.profiles import gender_of, rating_summaries
from models.profile import Profile, ProfileUpdate, RatingSummary, Review, ReviewList

router = APIRouter(tags=["profile"])


@router.get("/me/profile", response_model=Profile)
async def my_profile(user: dict = Depends(require_user)):
    return Profile(user_id=user["user_id"], gender=await gender_of(user["user_id"]))


@router.put("/me/profile", response_model=Profile)
async def update_profile(body: ProfileUpdate, user: dict = Depends(require_user)):
    uid = user["user_id"]
    await db.profiles.update_one({"user_id": uid}, {"$set": {"user_id": uid, "gender": body.gender}}, upsert=True)
    # Keep the copy on active rides in sync so matching uses the current answer.
    await db.rides.update_many({"owner_id": uid, "status": {"$in": ["active", "full"]}}, {"$set": {"owner_gender": body.gender}})
    if body.gender != "female":
        await db.rides.update_many({"owner_id": uid, "status": {"$in": ["active", "full"]}}, {"$set": {"women_only": False}})
    return Profile(user_id=uid, gender=body.gender)


async def _reviews(user_id: str) -> ReviewList:
    s = (await rating_summaries([user_id])).get(user_id)
    rows = await db.ratings.find({"ratee_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(30)
    items = [Review(stars=r["stars"], comment=r.get("comment"), by=(r.get("rater_name") or "Traveller").split(" ")[0], created_at=r["created_at"]) for r in rows]
    return ReviewList(average=s[0] if s else None, count=s[1] if s else 0, items=items)


@router.get("/me/reviews", response_model=ReviewList)
async def my_reviews(user: dict = Depends(require_user)):
    return await _reviews(user["user_id"])


@router.get("/users/{user_id}/reviews", response_model=ReviewList)
async def user_reviews(user_id: str, _user: dict = Depends(require_user)):
    return await _reviews(user_id)


@router.get("/users/{user_id}/rating", response_model=RatingSummary)
async def user_rating(user_id: str, _user: dict = Depends(require_user)):
    s = (await rating_summaries([user_id])).get(user_id)
    return RatingSummary(average=s[0], count=s[1]) if s else RatingSummary()
