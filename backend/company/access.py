"""Works out what the person asking may do. Read again on every request, so every change works at once.

CEO ("owner"): users.is_admin = true, given only by manage.py or CEO_EMAIL (company/bootstrap.py), never from the portal.
Everyone else: a role (users.admin_role) plus or minus what the CEO set for that one person (`access_overrides`)."""

from dataclasses import dataclass, field
from typing import Optional

from fastapi import Depends, HTTPException

from clerk_auth import require_user
from company.catalog import PERMISSIONS, ROLES, SCOPES, with_view
from lib.db import db
from lib.notify import notify
from models.rides import utcnow

OWNER = "owner"
CEO = {"name": "CEO", "level": 0, "scope": "company", "permissions": sorted(PERMISSIONS), "description": "Everything", "department_id": None, "active": True}
NOT_ON_TEAM = {"is_admin": {"$ne": True}, "admin_role": None, "deleted_at": None}  # customers
ON_TEAM = {"$or": [{"is_admin": True}, {"admin_role": {"$type": "string"}}], "deleted_at": None}


@dataclass
class Access:
    role: str
    role_name: str
    level: int
    scope: str
    permissions: set[str] = field(default_factory=set)


# --- Roles: the usual ones from the code, changed or added to by the CEO in the database ---
async def all_roles() -> dict[str, dict]:
    saved = {r["id"]: r async for r in db.roles.find({}, {"_id": 0})}
    return {**{k: {**v, "id": k, "custom": False, "changed": False} for k, v in ROLES.items()}, **{k: {**v, "custom": k not in ROLES, "changed": True} for k, v in saved.items()}}


async def role_doc(role: Optional[str]) -> Optional[dict]:
    if role == OWNER:
        return CEO
    if not role:
        return None
    return await db.roles.find_one({"id": role}, {"_id": 0}) or ROLES.get(role)


def _role_in(doc: Optional[dict]) -> Optional[str]:
    if not doc or doc.get("deleted_at"):
        return None
    return OWNER if doc.get("is_admin") is True else doc.get("admin_role")


async def role_of(user_id: str) -> Optional[str]:
    """Also for a paused person: they still work here. Use access_of for what they may do."""
    return _role_in(await db.users.find_one({"user_id": user_id}, {"_id": 0, "is_admin": 1, "admin_role": 1, "deleted_at": 1}))


async def overrides_of(user_id: str) -> list[dict]:
    """Only what counts now: temporary access past its time is ignored even if nobody removed it."""
    return await db.access_overrides.find({"user_id": user_id, "$or": [{"expires_at": None}, {"expires_at": {"$gt": utcnow()}}]}, {"_id": 0}).to_list(200)


async def access_of(user_id: str) -> Optional[Access]:
    account = await db.users.find_one({"user_id": user_id}, {"_id": 0, "is_admin": 1, "admin_role": 1, "deleted_at": 1, "work_paused_at": 1})
    role = _role_in(account)
    r = await role_doc(role)
    if not r or (account.get("work_paused_at") and role != OWNER):
        return None
    if role == OWNER:
        return Access(OWNER, "CEO", 0, "company", set(PERMISSIONS))
    allowed = set(r["permissions"]) if r["active"] else set()
    extra = await overrides_of(user_id)
    allowed |= with_view(o["permission"] for o in extra if o["effect"] == "allow")
    denied = {o["permission"] for o in extra if o["effect"] == "deny"}
    # Without "view" nothing else in that module works either.
    denied |= {p for p in allowed for d in denied if d.endswith(":view") and p.split(":")[0] == d.split(":")[0]}
    return Access(role, r["name"], r["level"], r["scope"], (allowed - denied) & PERMISSIONS)


async def staff_user(user: dict = Depends(require_user)) -> dict:
    """Anyone who works here and is not paused."""
    a = await access_of(user["user_id"])
    if not a:
        raise HTTPException(status_code=403, detail="Only the company team can do this")
    return {**user, "role": a.role, "level": a.level, "scope": a.scope, "permissions": a.permissions}


def can(permission: str):
    """Route guard: `Depends(can("customers:view"))`."""
    assert permission in PERMISSIONS, permission

    async def check(user: dict = Depends(staff_user)) -> dict:
        if permission not in user["permissions"]:
            raise HTTPException(status_code=403, detail="This is not part of your work. Ask your admin.")
        return user

    check.permission = permission
    return check


async def owner_only(user: dict = Depends(staff_user)) -> dict:
    if user["role"] != OWNER:
        raise HTTPException(status_code=403, detail="Only the CEO can do this")
    return user


# --- Nobody can touch people at or above their level, or hand out more than they have ---
async def check_level(user: dict, role: str) -> None:
    if role == OWNER:
        raise HTTPException(status_code=403, detail="The CEO cannot be changed here")
    r = await role_doc(role)
    if user["role"] != OWNER and (not r or r["level"] <= user["level"]):
        raise HTTPException(status_code=403, detail="Only someone above this person's level can do this")


async def check_grant(user: dict, role: str) -> None:
    r = await role_doc(role)
    if role == OWNER or not r or not r["active"]:
        raise HTTPException(status_code=422, detail="Choose a role from the list")
    await check_level(user, role)
    if user["role"] != OWNER and (not set(r["permissions"]) <= user["permissions"] or SCOPES.index(r["scope"]) > SCOPES.index(user["scope"])):
        raise HTTPException(status_code=403, detail="This role can do more than you can. Ask the CEO to give it.")


async def tell_who_can(permission: str, title: str, body: str, link: str) -> None:
    async for member in db.users.find(ON_TEAM, {"_id": 0, "user_id": 1}):
        a = await access_of(member["user_id"])
        if a and permission in a.permissions:
            await notify(member["user_id"], "request", title, body[:120], link)
