"""What the approvals, leave and attendance routes take in and give out."""

from datetime import date, datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints, model_validator

from company.models import Name, Person

Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Needed = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
Clock = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
KindId = Literal["leave", "correction", "other"]


# --- Approval steps ---
class Approver(BaseModel):
    who: Literal["manager", "department_head", "hr", "ceo", "person", "role"]
    id: Optional[str] = Field(default=None, max_length=80)  # for a chosen person or role


class When(BaseModel):
    fact: Literal["days", "amount"]
    least: float = Field(gt=0, le=10_000_000)


class Step(BaseModel):
    approvers: list[Approver] = Field(min_length=1, max_length=5)
    need: Literal["all", "any"] = "all"
    days: int = Field(default=2, ge=1, le=30)
    late: Literal["manager", "ceo", "wait"] = "manager"
    reject: Literal["stop", "back"] = "stop"
    when: Optional[When] = None


class Steps(BaseModel):
    steps: list[Step] = Field(min_length=1, max_length=10)


class Workflow(Steps):
    kind: KindId
    name: str
    facts: list[str]  # what a condition can use
    changed: bool
    changed_by: Optional[str] = None
    changed_at: Optional[datetime] = None


class TrySteps(Steps):
    user_id: str = Field(max_length=80)
    facts: dict[Literal["days", "amount"], Annotated[float, Field(ge=0, le=10_000_000)]] = {}


class PlannedStep(BaseModel):
    asked: bool
    people: list[str]
    text: str


# --- Requests ---
class RequestCreate(BaseModel):
    kind: KindId
    data: dict = Field(max_length=10)


class Resend(BaseModel):
    data: dict = Field(max_length=10)


class Preview(BaseModel):
    title: str
    steps: list[PlannedStep]


class Decide(BaseModel):
    action: Literal["approve", "reject", "changes"]
    note: Note = ""
    round: int  # which sending was read, so an old page cannot answer a changed request


class Comment(BaseModel):
    text: Needed


class Give(BaseModel):
    user_id: str = Field(max_length=80)


class Event(BaseModel):
    at: datetime
    who: str
    action: str
    note: Optional[str] = None


class Slot(BaseModel):
    label: str
    names: list[str]
    done_by: Optional[str] = None


class RequestRow(BaseModel):
    id: str
    kind: KindId
    title: str
    text: Optional[str] = None
    person: Person
    status: Literal["open", "changes", "approved", "rejected", "cancelled"]
    created_at: datetime
    due_at: Optional[datetime] = None
    waiting_for: list[str]
    round: int
    can_decide: bool
    mine: bool


class RequestDetail(RequestRow):
    data: dict
    step: int
    steps_total: int
    slots: list[Slot]
    history: list[Event]
    can_cancel: bool


class Away(BaseModel):
    to: str = Field(max_length=80)
    first: date
    last: date

    @model_validator(mode="after")
    def _order(self):
        if self.last < self.first or (self.last - self.first).days > 90:
            raise ValueError("Choose dates in order, up to 90 days")
        return self


class AwayOut(BaseModel):
    to: Person
    first: date
    last: date


# --- Leave and attendance ---
class LeaveType(BaseModel):
    id: Optional[str] = Field(default=None, max_length=40)
    name: Name
    days: Optional[float] = Field(default=None, ge=0, le=365)  # None: no limit, and not paid


class LeaveTypes(BaseModel):
    types: list[LeaveType] = Field(min_length=1, max_length=12)


class LeaveLeft(BaseModel):
    id: str
    name: str
    days: Optional[float]
    used: float
    waiting: float
    left: Optional[float]


class LeaveRow(BaseModel):
    person: Person
    start: date
    end: date
    days: float
    status: Literal["open", "changes", "approved"]


class Holiday(BaseModel):
    day: date
    name: Name


class OfficeTime(BaseModel):
    start: Clock
    end: Clock
    grace_min: int = Field(ge=0, le=120)
    days_off: list[Annotated[int, Field(ge=0, le=6)]] = Field(max_length=6)

    @model_validator(mode="after")
    def _order(self):
        if self.end <= self.start:
            raise ValueError("Office closing time must be after opening time")
        self.days_off = sorted(set(self.days_off))
        return self


class Office(OfficeTime):
    holidays: list[Holiday]
    leave_types: list[LeaveType]


class Day(BaseModel):
    day: date
    state: Literal["working", "done", "forgot", "leave", "off", "absent", "not_in", "none"]
    first_in: Optional[datetime] = None
    last_out: Optional[datetime] = None
    minutes: int = 0  # finished work only; the page adds the running part from `since`
    since: Optional[datetime] = None
    late_min: int = 0
    text: Optional[str] = None  # holiday name
    corrected: bool = False


class MyMonth(BaseModel):
    today: Day
    days: list[Day]
    worked: int
    minutes: int
    late: int
    leave: float
    absent: int


class TeamDay(BaseModel):
    person: Person
    role_name: str
    today: Day
