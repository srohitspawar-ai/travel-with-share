"""What the company routes take in and give out."""

from datetime import date, datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]


class Person(BaseModel):
    user_id: str
    name: str


class Employee(Person):
    code: str
    email: Optional[str] = None
    role: str
    role_name: str
    paused: bool = False
    title: Optional[str] = None
    department_id: Optional[str] = None
    team_id: Optional[str] = None
    manager: Optional[Person] = None
    joined_on: Optional[date] = None


class EmployeeDetail(Employee):
    can_change: bool
    reports: list[Person]  # people who report to them


class EmployeeUpdate(BaseModel):
    name: Name
    role: str = Field(min_length=2, max_length=40)
    title: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""
    department_id: Optional[str] = None
    team_id: Optional[str] = None
    manager_id: Optional[str] = None
    joined_on: Optional[date] = None


class Team(BaseModel):
    id: str
    name: str
    lead_id: Optional[str] = None


class Department(BaseModel):
    id: str
    name: str
    head_id: Optional[str] = None
    people: int
    teams: list[Team]


class DepartmentSave(BaseModel):
    name: Name
    head_id: Optional[str] = None


class TeamSave(BaseModel):
    name: Name
    lead_id: Optional[str] = None


Scope = Literal["own", "team", "department", "company"]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class RoleSave(BaseModel):
    name: Name
    description: Short = ""
    department_id: Optional[str] = None
    level: int = Field(ge=1, le=9)
    scope: Scope
    permissions: list[str] = Field(max_length=100)
    active: bool = True


class RoleOut(RoleSave):
    id: str
    custom: bool
    changed: bool
    people: int


class Module(BaseModel):
    id: str
    name: str
    actions: dict[str, str]


class Catalog(BaseModel):
    actions: list[str]
    modules: list[Module]
    later: list[str]
    sensitive: list[str]


class RoleChoice(BaseModel):
    id: str
    name: str


class AccessUser(Person):
    code: str
    email: Optional[str] = None
    role: str
    role_name: str
    title: Optional[str] = None
    department_id: Optional[str] = None
    paused: bool
    last_seen_at: Optional[datetime] = None
    special: int  # how many rules are set only for them


class OverrideCreate(BaseModel):
    permission: str = Field(max_length=60)
    effect: Literal["allow", "deny"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=200)]
    expires_at: Optional[datetime] = None


class Override(OverrideCreate):
    id: str
    user_id: str
    name: str
    given_by: str
    created_at: datetime


class AccessDetail(AccessUser):
    level: int
    scope: Scope
    extra_departments: list[str]
    permissions: list[str]  # what they can really do now
    role_permissions: list[str]
    overrides: list[Override]


class DepartmentAccess(BaseModel):
    department_ids: list[str] = Field(max_length=50)


class Reason(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=200)]


class Me(Person):
    role: str
    role_name: str
    code: str
    title: Optional[str] = None
    department: Optional[str] = None
    team: Optional[str] = None
    manager: Optional[Person] = None
    joined_on: Optional[date] = None
    permissions: list[str]
    scope: Scope
    team_size: int


class Numbers(BaseModel):
    employees: int
    new_this_month: int
    paused: int
    open_invites: int
    by_department: list[dict]
    joined_by_month: list[dict]


class Hit(BaseModel):
    kind: Literal["employee", "customer"]
    id: str
    name: str
    text: str


class LogRow(BaseModel):
    id: str
    actor: str
    action: str
    area: Optional[str] = None
    created_at: datetime
