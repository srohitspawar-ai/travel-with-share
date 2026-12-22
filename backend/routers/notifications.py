"""In-app notifications (alerts bell)."""

from fastapi import APIRouter, Depends

from clerk_auth import require_user
from lib.db import db
from lib.notify import release_due_rides
from models.rides import Notification, NotificationList

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=NotificationList)
async def list_notifications(user: dict = Depends(require_user)):
    await release_due_rides()
    uid = user["user_id"]
    docs = await db.notifications.find({"user_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(50)
    unread = await db.notifications.count_documents({"user_id": uid, "read": False})
    return NotificationList(unread=unread, items=[Notification(**d) for d in docs])


@router.post("/read-all", response_model=NotificationList)
async def read_all(user: dict = Depends(require_user)):
    await db.notifications.update_many({"user_id": user["user_id"], "read": False}, {"$set": {"read": True}})
    return await list_notifications(user)


@router.post("/{notification_id}/read", response_model=NotificationList)
async def read_one(notification_id: str, user: dict = Depends(require_user)):
    await db.notifications.update_one({"id": notification_id, "user_id": user["user_id"]}, {"$set": {"read": True}})
    return await list_notifications(user)
