"""Goods carrying: a truck or tempo with spare space takes parcels. Mirrored in frontend/src/lib/goods.ts."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from models.rides import Place

MAX_VALUE = 10_000  # rupees; keeps parcels well below e-way bill limits
PHOTO_PREFIX = "data:image/jpeg;base64,"
Photo = Field(min_length=100, max_length=600_000)
PHONE = r"^\+?[0-9][0-9 \-]{8,14}[0-9]$"
Phone = Field(pattern=PHONE)
Phone_optional = Field(default=None, pattern=PHONE)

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
    share_docs: bool = False  # senders I accept may see my licence and RC


class Carrier(BaseModel):
    user_id: str
    name: str
    phone: str
    vehicle_kind: VehicleKind
    vehicle_number: str
    status: Literal["pending", "approved", "rejected"]
    note: Optional[str] = None
    share_docs: bool = False
    needs_approval: bool = False  # refused before: may publish again only once approved


class CarrierDocs(Carrier):
    vehicle_photo: str
    licence_photo: str
    rc_photo: str


class VehicleCheck(BaseModel):
    """What anyone may look at before asking to send."""
    carrier_name: str
    vehicle_number: str
    vehicle_photo: str
    verified: bool


class DocumentCheck(VehicleCheck):
    """Only for a sender whose parcel the carrier has accepted."""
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
    # 0 = not set: sender and carrier agree it between themselves. Trips published earlier may still have one.
    price: float = Field(default=0, ge=0, le=100_000)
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
    over: bool = False  # it should have arrived by now, and nothing is on board
    verified: bool = False  # the admin has checked the carrier's documents
    status: Literal["open", "completed", "cancelled"] = "open"
    rating: Optional[float] = None
    rating_count: int = 0


class RoutePlaces(BaseModel):
    pickup: Place
    destination: Place


class ParcelCreate(BaseModel):
    what: str = Field(min_length=3, max_length=200)
    weight_kg: int = Field(ge=1, le=20_000)
    value: float = Field(default=0, ge=0, le=MAX_VALUE)  # no longer asked: the tick covers it
    photo: str = Photo
    sender_name: str = Field(min_length=2, max_length=60)
    # Given after the carrier accepts (ParcelContacts). Pages opened before that change still send them here.
    sender_phone: Optional[str] = Phone_optional
    receiver_name: Optional[str] = Field(default=None, min_length=2, max_length=60)
    receiver_phone: Optional[str] = Phone_optional
    nothing_banned: bool
    vehicle_checked: bool = False
    pickup: Optional[Place] = None  # where on the route; the trip's ends if left out
    drop: Optional[Place] = None


class ParcelContacts(BaseModel):
    """Asked only once the carrier has accepted, and needed for the pickup code."""
    sender_phone: str = Phone
    receiver_name: str = Field(min_length=2, max_length=60)
    receiver_phone: str = Phone


class PriceOffer(BaseModel):
    price: int = Field(ge=1, le=100_000)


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
    accuracy: Optional[float] = Field(default=None, ge=0)  # metres, from the phone


class Parcel(ParcelSummary):
    value: float
    pickup_point: Position
    drop_point: Position
    # Phone numbers appear only once the carrier has accepted and the sender has added theirs.
    other_id: str
    other_phone: Optional[str] = None
    receiver_name: Optional[str] = None  # the carrier sees the receiver once the parcel is on board
    receiver_phone: Optional[str] = None
    vehicle_number: Optional[str] = None
    offer: Optional[int] = None  # price the carrier asks, until the sender agrees
    needs: list[Literal["documents", "contacts", "price"]] = Field(default_factory=list)  # what the sender must do before pickup
    chat_open: bool = False
    check_docs: bool = False  # sender must look at the carrier's documents to get the pickup code
    pickup_code: Optional[str] = None  # sender only
    delivery_code: Optional[str] = None  # sender only, who passes it to the receiver
    position: Optional[Position] = None
    position_at: Optional[datetime] = None
    rated: bool = False


class ParcelPhotos(BaseModel):
    photo: Optional[str] = None  # all three are removed 30 days after the parcel is finished
    pickup_photo: Optional[str] = None
    delivery_photo: Optional[str] = None


class CodeAndPhoto(BaseModel):
    code: str = Field(min_length=4, max_length=4)
    photo: str = Photo
    parcel_checked: bool = False  # at pickup: the carrier looked at the parcel


class Reason(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
