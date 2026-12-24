"""Ride discovery (search published rides) and consent-based contact sharing."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from models.rides import Ride


class RidePassenger(BaseModel):
    name: str  # first name only
    is_me: bool = False
    seats: int = 1
    from_place: str
    to_place: str
    rating: Optional[float] = None
    rating_count: int = 0


class RideReport(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class RideSearchResult(BaseModel):
    ride: Ride
    from_km: float  # searcher's origin → nearest point of the ride (pickup or on its route)
    to_km: float  # searcher's destination → nearest point of the ride
    on_the_way: bool  # matched on the ride's road route rather than at its start / end
    part_of_route: bool = False  # the ride covers only a stretch of the searcher's route
    shared_km: Optional[float] = None  # length of that stretch
    share_cost_per_seat: Optional[float] = None  # expected cost per seat once you join
    cost_basis: Optional[Literal["seat", "booked", "estimate", "fuel"]] = None
    my_request_id: Optional[str] = None  # I already asked to join this ride (open request)
    my_request_status: Optional[Literal["pending", "accepted", "confirmed"]] = None
    passengers: list[RidePassenger] = Field(default_factory=list)  # already confirmed on this ride


class ContactShare(BaseModel):
    phone: str = Field(min_length=7, max_length=20)


class SharedContact(BaseModel):
    user_id: str
    name: str
    phone: str
    is_me: bool


class ContactState(BaseModel):
    """Numbers are revealed only when BOTH travellers have consented."""
    my_consent: bool
    my_phone: Optional[str] = None
    other_consented: bool
    contacts: list[SharedContact] = Field(default_factory=list)


class LocationUpdate(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy: Optional[float] = Field(default=None, ge=0)  # metres, from the phone


class LivePerson(BaseModel):
    user_id: str
    name: str
    is_me: bool
    lat: float
    lng: float
    accuracy: Optional[float] = None  # metres: how far off this may be
    updated_at: datetime


class TrackState(BaseModel):
    """The journey, plus whoever of the two travellers is sharing their position right now."""
    start: LocationUpdate
    destination: LocationUpdate
    route: list[list[float]]  # [[lng, lat]]
    people: list[LivePerson] = Field(default_factory=list)
