"""Traveller profile + ratings + public ride view. Mirrored in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

from models.fare import Participation, RideMode

Gender = Literal["female", "male", "other", "undisclosed"]


class Profile(BaseModel):
    user_id: str
    gender: Gender = "undisclosed"  # self-declared, not ID-verified


class ProfileUpdate(BaseModel):
    gender: Gender


class RatingCreate(BaseModel):
    stars: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=300)


class Rating(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    connection_id: str
    rater_id: str
    rater_name: str
    ratee_id: str
    stars: int
    comment: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class RatingSummary(BaseModel):
    average: Optional[float] = None
    count: int = 0


class Review(BaseModel):
    stars: int
    comment: Optional[str] = None
    by: str  # reviewer's first name
    created_at: datetime


class ReviewList(BaseModel):
    average: Optional[float] = None
    count: int = 0
    items: list[Review] = Field(default_factory=list)


class PublicRide(BaseModel):
    """What a shared WhatsApp link shows before sign-in — no user ids."""
    id: str
    owner_name: str
    participation: Participation
    mode: RideMode
    pickup_label: str
    destination_label: str
    departure_at: datetime
    seats_available: int
    seats_total: int
    fare_label: str
    women_only: bool
    status: str
    owner_rating: Optional[float] = None
    owner_rating_count: int = 0
    vehicle_type: Optional[str] = None
