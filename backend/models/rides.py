"""Ride + matching + connection models. Mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone, timedelta
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from models.fare import FareInput, FareResult, Participation, RideMode

PlaceType = Literal["airport", "railway", "bus_stop", "home", "office", "other"]
RideStatus = Literal["active", "full", "completed", "cancelled"]
ConnectionStatus = Literal["pending", "accepted", "declined", "cancelled", "confirmed"]


def _uuid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(dt: datetime) -> datetime:
    """Motor returns naive datetimes; treat them as UTC."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


class GeoPoint(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Place(BaseModel):
    label: str = Field(min_length=1, max_length=300)
    place_type: PlaceType = "other"
    point: GeoPoint


class RidePreferences(BaseModel):
    dest_radius_m: int = Field(default=1000, ge=100, le=20000)
    pickup_radius_m: int = Field(default=1000, ge=100, le=20000)
    max_detour_km: float = Field(default=3, ge=0, le=50)
    time_window_min: int = Field(default=60, ge=10, le=720)


class ArrivalInfo(BaseModel):
    """Airport / station arrival: the ride is broadcast automatically when the traveller lands."""
    kind: Literal["flight", "train"]
    number: str = Field(min_length=2, max_length=12)
    arrival_at: datetime  # scheduled/estimated arrival (UTC)
    source: Literal["manual", "live"] = "manual"
    status: Optional[str] = None  # live provider status, e.g. "Expected", "Arrived"

    @field_validator("arrival_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class RouteInfo(BaseModel):
    distance_km: float
    duration_min: float
    geometry: list[list[float]]  # [[lng, lat], ...]
    source: Literal["osrm", "google", "estimate"]


VehicleType = Literal["car", "bike"]  # own-vehicle rides only
VEHICLE_PARTICIPATION = ("booked", "own_car")
CAB_PROVIDERS = ("ola", "uber", "rapido", "other", "undecided")


class RideCreate(BaseModel):
    owner_name: str = Field(min_length=1, max_length=60)
    participation: Participation = "booked"
    mode: RideMode
    pickup: Place
    destination: Place
    departure_at: datetime
    seats_total: int = Field(ge=1, le=6)
    seat_price: Optional[float] = Field(default=None, ge=0, le=100_000)  # fixed price per seat, set by the ride owner
    booked_fare: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    estimated_fare: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    fuel_cost_per_km: Optional[float] = Field(default=None, ge=0, le=1000)
    vehicle_note: Optional[str] = Field(default=None, max_length=120)
    vehicle_number: Optional[str] = Field(default=None, max_length=15)
    preferences: RidePreferences = Field(default_factory=RidePreferences)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    arrival: Optional[ArrivalInfo] = None
    women_only: bool = False
    vehicle_type: Optional[VehicleType] = None

    @model_validator(mode="after")
    def _check(self):
        p = self.participation
        self.vehicle_type = (self.vehicle_type or "car") if p == "own_car" else None
        if self.vehicle_type == "bike" and self.seats_total != 1:
            raise ValueError("A bike has 1 seat to share")
        if p == "own_car" and (self.mode != "own_car" or (self.fuel_cost_per_km is None and not self.seat_price)):
            raise ValueError("Enter your fuel cost per km for own-car rides")
        if p == "booked":
            if self.mode not in CAB_PROVIDERS or self.mode == "undecided":
                raise ValueError("Choose which cab you booked (Ola, Uber, Rapido or other)")
            if self.booked_fare is None and not self.seat_price:
                raise ValueError("Enter the fare shown in your cab booking")
        if p == "will_book":
            if self.mode not in CAB_PROVIDERS:
                raise ValueError("Choose the cab you plan to book (or 'not decided')")
            if self.estimated_fare is None and not self.seat_price:
                raise ValueError("Enter the estimated fare for the cab you plan to book")
        if p == "join" and self.mode != "none":
            raise ValueError("Joining travellers have no vehicle")
        return self


class RideUpdate(BaseModel):
    preferences: Optional[RidePreferences] = None
    status: Optional[Literal["cancelled", "completed"]] = None


class Ride(BaseModel):
    from_interest: bool = False  # made automatically to join someone, not published by the owner
    id: str = Field(default_factory=_uuid)
    owner_id: str
    owner_name: str
    participation: Participation = "booked"
    mode: RideMode
    pickup: Place
    destination: Place
    departure_at: datetime
    seats_total: int
    seats_available: int
    seat_price: Optional[float] = None
    booked_fare: Optional[float] = None
    estimated_fare: Optional[float] = None
    fuel_cost_per_km: Optional[float] = None
    vehicle_note: Optional[str] = None
    preferences: RidePreferences
    currency: str = "INR"
    route: RouteInfo
    status: RideStatus = "active"
    arrival: Optional[ArrivalInfo] = None
    visible_from: Optional[datetime] = None  # hidden from others until then (arrival mode)
    women_only: bool = False
    owner_gender: str = "undisclosed"  # copied from the owner's profile at broadcast time
    owner_rating: Optional[float] = None  # computed per response, not stored
    owner_rating_count: int = 0
    created_at: datetime = Field(default_factory=utcnow)
    vehicle_type: Optional[VehicleType] = None

    @model_validator(mode="after")
    def _default_vehicle(self):
        # Own-vehicle rides saved before bikes existed are cars.
        if self.participation == "own_car" and self.vehicle_type is None:
            self.vehicle_type = "car"
        return self

    @field_validator("visible_from")
    @classmethod
    def _utc_opt(cls, v: Optional[datetime]) -> Optional[datetime]:
        return as_utc(v) if v else v

    @field_validator("departure_at", "created_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class MatchBreakdown(BaseModel):
    dest_distance_km: float
    pickup_distance_km: float
    route_overlap_pct: float
    direction_diff_deg: float
    detour_km: float
    departure_gap_min: float
    drop_order: str
    score: float


class Match(BaseModel):
    ride: Ride
    breakdown: MatchBreakdown
    connection_id: Optional[str] = None
    connection_status: Optional[ConnectionStatus] = None


def not_started() -> datetime:
    """Rides leaving after this can still be found and joined. The leaving minute itself counts as not started."""
    return utcnow() - timedelta(minutes=1)


class RideSummary(BaseModel):
    id: str
    owner_name: str
    participation: Participation = "booked"
    mode: RideMode
    pickup_label: str
    destination_label: str
    departure_at: datetime
    route_km: float
    booked_fare: Optional[float] = None
    estimated_fare: Optional[float] = None
    fuel_cost_per_km: Optional[float] = None
    seats_total: int = 1
    seat_price: Optional[float] = None
    pickup_point: Optional["Place"] = None
    vehicle_type: Optional[VehicleType] = None

    @field_validator("departure_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class ConnectionCreate(BaseModel):
    from_ride_id: str
    to_ride_id: str
    message: Optional[str] = Field(default=None, max_length=300)


class InterestCreate(BaseModel):
    """'I'm Interested – Let's Go Together' from a broadcast. Without from_ride_id a matching
    ride is created for the user (join, or will_book when the broadcast is a joiner)."""
    to_ride_id: str
    from_ride_id: Optional[str] = None
    owner_name: str = Field(min_length=1, max_length=60)
    message: Optional[str] = Field(default=None, max_length=300)
    # "Can I Join You?" from search: where the passenger gets on / off and how many seats.
    pickup: Optional[Place] = None
    destination: Optional[Place] = None
    seats: int = Field(default=1, ge=1, le=6)


class PickupProposalCreate(BaseModel):
    place: Place


class MarkBooked(BaseModel):
    mode: RideMode
    booked_fare: float = Field(ge=0, le=1_000_000)

    booker: Optional[Literal["host", "requester"]] = None


class FareProposal(BaseModel):
    input: FareInput
    result: FareResult
    proposed_by: str
    proposed_by_name: str
    proposed_at: datetime
    previous_total: Optional[float] = None  # estimate total before the real booked fare arrived
    auto_updated: bool = False

    @field_validator("proposed_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class Connection(BaseModel):
    id: str = Field(default_factory=_uuid)
    requester_id: str
    requester_name: str
    host_id: str
    host_name: str
    from_ride: RideSummary  # requester's ride
    to_ride: RideSummary  # host's ride (the one asked to share)
    message: Optional[str] = None
    status: ConnectionStatus = "pending"
    breakdown: MatchBreakdown
    fare_proposal: Optional[FareProposal] = None
    fare_agreed_by: list[str] = Field(default_factory=list)
    booker_id: Optional[str] = None  # who books / drives (resolved when the fare is proposed)
    vehicle_ride_id: Optional[str] = None  # ride whose seats are used
    pickup_point: Optional[Place] = None
    pickup_proposed_by: Optional[str] = None
    pickup_agreed_by: list[str] = Field(default_factory=list)
    party_size: int = 1
    seat_price: Optional[float] = None  # price per seat when the ride was confirmed
    rated_by: list[str] = Field(default_factory=list)
    outcome: Optional[Literal["completed", "cancelled"]] = None  # set in replies once the shared ride is over
    # Set in replies: when the vehicle leaves, should arrive, and when the ride completes by itself.
    leaves_at: Optional[datetime] = None
    arrives_at: Optional[datetime] = None
    closes_at: Optional[datetime] = None
    currency: str = "INR"
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)

    @field_validator("created_at", "updated_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class LiveConnection(Connection):
    """A request or confirmed ride that is still going on, with what is happening now."""
    started: bool = False  # the start code was used
    partner_live: bool = False  # the other person is sharing their place right now


class FareProposalCreate(BaseModel):
    input: FareInput
    booker: Optional[Literal["host", "requester"]] = None  # needed only when both plan to book


class CoRider(BaseModel):
    name: str
    distance_km: float


class ChatMessage(BaseModel):
    id: str = Field(default_factory=_uuid)
    connection_id: str
    sender_id: str
    sender_name: str
    text: str
    created_at: datetime = Field(default_factory=utcnow)

    @field_validator("created_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class ChatMessageCreate(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    id: Optional[str] = Field(default=None, pattern=r"^[0-9a-f-]{36}$")  # made by the phone, so a repeat is not a second message


NotificationKind = Literal["match", "request", "accepted", "declined", "fare", "confirmed", "cancelled", "message", "broadcast", "contact", "completed"]


class Notification(BaseModel):
    id: str = Field(default_factory=_uuid)
    user_id: str
    kind: NotificationKind
    title: str
    body: str
    link: str
    ride_id: Optional[str] = None  # another traveller's ride the alert is about
    read: bool = False
    created_at: datetime = Field(default_factory=utcnow)

    @field_validator("created_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return as_utc(v)


class NotificationList(BaseModel):
    unread: int
    items: list[Notification]


class FlightStatus(BaseModel):
    flight_number: str
    status: Optional[str] = None
    arrival_at: Optional[datetime] = None  # best known arrival (actual > revised > scheduled), UTC
    scheduled_arrival_at: Optional[datetime] = None
    airport_name: Optional[str] = None
    airport_iata: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
