"""Goods carrying: a truck or tempo with spare space takes parcels. Mirrored in frontend/src/lib/goods.ts."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from models.rides import Place

MAX_VALUE = 10_000  # rupees; keeps parcels well below e-way bill limits
PHOTO_PREFIX = "data:image/jpeg;base64,"
Photo = Field(min_length=100, max_length=600_000)
Phone = Field(pattern=r"^\+?[0-9][0-9 \-]{8,14}[0-9]$")

VehicleKind = Literal["tempo", "pickup", "truck"]  # goods vehicles only, never a private car


class CarrierApply(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    phone: str = Phone
    vehicle_kind: VehicleKind
    vehicle_number: str = Field(min_length=6, max_length=15)
    vehicle_photo: str = Photo
    licence_photo: str = Photo
    rc_photo: str = Photo
    declared: bool  # goods vehicle with valid registration, insurance and licence


class Carrier(BaseModel):
    user_id: str
    name: str
    phone: str
    vehicle_kind: VehicleKind
    vehicle_number: str
    status: Literal["pending", "approved", "rejected"]
    note: Optional[str] = None


class CarrierDocs(Carrier):
    vehicle_photo: str
    licence_photo: str
    rc_photo: str


class Decision(BaseModel):
    approve: bool
    note: str = Field(default="", max_length=200)


class GoodsMe(BaseModel):
    is_admin: bool
    carrier: Optional[Carrier] = None


class TripCreate(BaseModel):
    pickup: Place
    destination: Place
    departure_at: datetime
    space_kg: int = Field(ge=1, le=20_000)
    price: float = Field(ge=1, le=100_000)  # per parcel, set by the carrier
    note: str = Field(default="", max_length=200)


class Trip(BaseModel):
    id: str
    carrier_id: str
    carrier_name: str
    vehicle_kind: VehicleKind
    pickup: Place
    destination: Place
    departure_at: datetime
    space_kg: int
    free_kg: int
    price: float
    note: str = ""
    status: Literal["open", "cancelled"] = "open"
    rating: Optional[float] = None
    rating_count: int = 0


class ParcelCreate(BaseModel):
    what: str = Field(min_length=3, max_length=200)
    weight_kg: int = Field(ge=1, le=20_000)
    value: float = Field(ge=0, le=MAX_VALUE)
    photo: str = Photo
    sender_name: str = Field(min_length=2, max_length=60)
    sender_phone: str = Phone
    receiver_name: str = Field(min_length=2, max_length=60)
    receiver_phone: str = Phone
    nothing_banned: bool
    pickup: Optional[Place] = None  # where on the route; the trip's ends if left out
    drop: Optional[Place] = None


ParcelStatus = Literal["requested", "accepted", "picked", "delivered", "declined", "cancelled"]


class ParcelSummary(BaseModel):
    id: str
    trip_id: str
    what: str
    weight_kg: int
    price: float
    status: ParcelStatus
    from_label: str
    to_label: str
    departure_at: datetime
    other_name: str
    mine: bool  # True when I am the sender


class Position(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Parcel(ParcelSummary):
    value: float
    pickup_point: Position
    drop_point: Position
    # Phone numbers appear only once the carrier has accepted.
    other_id: str
    other_phone: Optional[str] = None
    receiver_name: str
    receiver_phone: Optional[str] = None
    vehicle_number: Optional[str] = None
    pickup_code: Optional[str] = None  # sender only
    delivery_code: Optional[str] = None  # sender only, who passes it to the receiver
    position: Optional[Position] = None
    rated: bool = False


class ParcelPhotos(BaseModel):
    photo: str
    pickup_photo: Optional[str] = None
    delivery_photo: Optional[str] = None


class CodeAndPhoto(BaseModel):
    code: str = Field(min_length=4, max_length=4)
    photo: str = Photo


class Reason(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
