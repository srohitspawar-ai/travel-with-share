"""Fare models. Mirrored in frontend/src/lib/types.ts."""

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

RideMode = Literal["own_car", "ola", "uber", "rapido", "other", "undecided", "none"]
# How the traveller takes part: planning to book, already booked, joining someone, or own car.
Participation = Literal["will_book", "booked", "join", "own_car"]


class FarePassenger(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    distance_km: float = Field(ge=0, le=5000)
    pays_detour: bool = False
    pays_waiting: bool = False


class FareInput(BaseModel):
    mode: RideMode
    currency: str = Field(default="INR", min_length=3, max_length=3)
    trip_distance_km: float = Field(ge=0, le=5000)
    booked_fare: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    fuel_cost_per_km: Optional[float] = Field(default=None, ge=0, le=1000)
    tolls: float = Field(default=0, ge=0, le=100_000)
    waiting_minutes: float = Field(default=0, ge=0, le=600)
    waiting_rate_per_min: float = Field(default=0, ge=0, le=1000)
    extra_distance_km: float = Field(default=0, ge=0, le=500)
    extra_rate_per_km: float = Field(default=0, ge=0, le=1000)
    split_method: Literal["equal", "distance"] = "distance"
    fare_is_estimate: bool = False  # True while the cab is only planned (not booked yet)
    passengers: list[FarePassenger] = Field(min_length=2, max_length=7)

    @model_validator(mode="after")
    def _base_cost_present(self):
        if self.mode == "own_car" and self.fuel_cost_per_km is None:
            raise ValueError("fuel_cost_per_km is required for own-car rides")
        if self.mode == "none":
            raise ValueError("Choose the vehicle: own car or a cab")
        if self.mode != "own_car" and self.booked_fare is None:
            raise ValueError("Enter the cab fare (booked or estimated)")
        return self


class FareShare(BaseModel):
    name: str
    distance_km: float
    trip_share: float
    toll_share: float
    detour_charge: float
    waiting_charge: float
    total: float


class FareResult(BaseModel):
    currency: str
    base_cost: float
    base_source: str
    tolls: float
    detour_cost: float
    waiting_cost: float
    total: float
    per_person_equal: float
    shares: list[FareShare]
    notes: list[str]


class FareEstimate(BaseModel):
    distance_km: float
    duration_min: float
    base_fare: float
    rate_per_km: float
    rate_per_min: float
    estimated_fare: float
    currency: str
    note: str
