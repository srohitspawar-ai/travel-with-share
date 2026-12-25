"""Access Management Center. CEO only: roles, what each person may do, pausing, temporary access and its history."""

import re
import uuid
from datetime import timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.errors import DuplicateKeyError

from company.access import CEO, OWNER, access_of, all_roles, check_level, overrides_of, owner_only, role_doc, role_of
from company.catalog import ACTIONS, LATER, MODULES, PERMISSIONS, ROLES, SENSITIVE, said, with_view
from company.models import AccessDetail, AccessUser, Catalog, DepartmentAccess, LogRow, Module, Override, OverrideCreate, Reason, RoleOut, RoleSave
from company.people import everyone, work_name
from lib.admin import log, staff_name
from lib.db import db
from lib.notify import notify
from models.rides import as_utc, utcnow

INDIA = timezone(timedelta(hours=5, minutes=30))

router = APIRouter(prefix="/company/access", tags=["access management"], dependencies=[Depends(owner_only)])


@router.get("/catalog", response_model=Catalog)
async def catalog():
    return Catalog(actions=list(ACTIONS), modules=[Module(id=k, name=n, actions=a) for k, (n, a) in MODULES.items()], later=list(LATER.values()), sensitive=sorted(SENSITIVE))


# --- Roles ---
@router.get("/roles", response_model=list[RoleOut])
async def roles():
    people = {r["_id"]: r["n"] async for r in db.users.aggregate([{"$match": {"is_admin": {"$ne": True}, "deleted_at": None}}, {"$group": {"_id": "$admin_role", "n": {"$sum": 1}}}])}
    return sorted((RoleOut(**r, people=people.get(k, 0)) for k, r in (await all_roles()).items()), key=lambda r: (r.level, r.name))


async def _clean(body: RoleSave, role_id: str = "") -> dict:
    if set(body.permissions) - PERMISSIONS:
        raise HTTPException(status_code=422, detail="Unknown permission")
    if any(r["name"].lower() == body.name.lower() and r["id"] != role_id for r in (await all_roles()).values()) or body.name.lower() == "ceo":
        raise HTTPException(status_code=409, detail="This role name is used already")
    if body.department_id and not await db.departments.find_one({"id": body.department_id}, {"_id": 1}):
        raise HTTPException(status_code=422, detail="This department does not exist now")
    return {**body.model_dump(), "permissions": sorted(with_view(body.permissions))}


def _difference(old: set[str], new: set[str]) -> str:
    return ", ".join([f"gave {said(p)}" for p in sorted(new - old)] + [f"took {said(p)}" for p in sorted(old - new)])


@router.post("/roles", status_code=201)
async def add_role(body: RoleSave, user: dict = Depends(owner_only)) -> dict:
    doc = await _clean(body)
    role_id = f"{re.sub(r'[^a-z0-9]+', '_', body.name.lower()).strip('_')[:24] or 'role'}_{uuid.uuid4().hex[:6]}"
    await db.roles.insert_one({**doc, "id": role_id, "created_at": utcnow()})
    await log(user["user_id"], f"Made the role {body.name}: {', '.join(map(said, doc['permissions'])) or 'nothing'}", "access")
    return {"id": role_id}


@router.put("/roles/{role_id}", status_code=204)
async def change_role(role_id: str, body: RoleSave, user: dict = Depends(owner_only)):
    old = await role_doc(role_id)
    if not old or role_id == OWNER:
        raise HTTPException(status_code=404, detail="Role not found")
    doc = await _clean(body, role_id)
    if not body.active and await db.users.find_one({"admin_role": role_id, "deleted_at": None}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="People still have this role. Give them another role first.")
    await db.roles.update_one({"id": role_id}, {"$set": {**doc, "updated_at": utcnow()}, "$setOnInsert": {"created_at": utcnow()}}, upsert=True)
    changes = [x for x in (_difference(set(old["permissions"]), set(doc["permissions"])), f"scope {old['scope']} to {body.scope}" if old["scope"] != body.scope else "",
                        f"level {old['level']} to {body.level}" if old["level"] != body.level else "", "" if old["active"] == body.active else ("switched on" if body.active else "switched off")) if x]
    await log(user["user_id"], f"Changed the role {body.name}" + (f": {'; '.join(changes)}" if changes else ""), "access")


@router.delete("/roles/{role_id}", status_code=204)
async def remove_role(role_id: str, user: dict = Depends(owner_only)):
    """A role you made is deleted. A usual role goes back to how it started."""
    r = await db.roles.find_one({"id": role_id}, {"_id": 0, "name": 1})
    if not r:
        raise HTTPException(status_code=404, detail="This role has no changes" if role_id in ROLES else "Role not found")
    if role_id not in ROLES and (await db.users.find_one({"admin_role": role_id, "deleted_at": None}, {"_id": 1}) or await db.admin_invites.find_one({"role": role_id, "expires_at": {"$gt": utcnow()}}, {"_id": 1})):
        raise HTTPException(status_code=409, detail="People or open links still use this role. Change them first.")
    await db.roles.delete_one({"id": role_id})
    await log(user["user_id"], f"{'Reset' if role_id in ROLES else 'Deleted'} the role {r['name']}", "access")


# --- People ---
@router.get("/users", response_model=list[AccessUser])
async def users():
    now = utcnow()
    special = {r["_id"]: r["n"] async for r in db.access_overrides.aggregate([{"$match": {"$or": [{"expires_at": None}, {"expires_at": {"$gt": now}}]}}, {"$group": {"_id": "$user_id", "n": {"$sum": 1}}}])}
    return [AccessUser(**{**r, "last_seen_at": as_utc(r["last_seen_at"]) if r["last_seen_at"] else None}, special=special.get(r["user_id"], 0)) for r in await everyone()]


async def _out(o: dict) -> Override:
    return Override(**{**o, "name": await work_name(o["user_id"]), "created_at": as_utc(o["created_at"]), "expires_at": as_utc(o["expires_at"]) if o["expires_at"] else None})


@router.get("/users/{user_id}", response_model=AccessDetail)
async def one_user(user_id: str):
    """Also the read-only preview: what this person can open, without signing in as them."""
    row = next(iter(await everyone({user_id})), None)
    if not row:
        raise HTTPException(status_code=404, detail="This person does not work here")
    r = CEO if row["role"] == OWNER else await role_doc(row["role"])
    now = await access_of(user_id)
    rules = [await _out(o) for o in await overrides_of(user_id)]
    return AccessDetail(**{**row, "last_seen_at": as_utc(row["last_seen_at"]) if row["last_seen_at"] else None}, special=len(rules), scope=r["scope"], permissions=sorted(now.permissions) if now else [],
                        role_permissions=sorted(r["permissions"]), overrides=rules)


async def _staff(user: dict, user_id: str) -> str:
    role = await role_of(user_id)
    if not role:
        raise HTTPException(status_code=404, detail="This person does not work here")
    await check_level(user, role)
    return role


@router.post("/users/{user_id}/overrides", response_model=Override, status_code=201)
async def add_override(user_id: str, body: OverrideCreate, user: dict = Depends(owner_only)):
    """One rule for one person, on top of their role. With an end time it stops by itself."""
    await _staff(user, user_id)
    if body.permission not in PERMISSIONS:
        raise HTTPException(status_code=422, detail="Unknown permission")
    ends = as_utc(body.expires_at) if body.expires_at else None
    if ends and ends <= utcnow():
        raise HTTPException(status_code=422, detail="Choose an end time in the future")
    doc = {**body.model_dump(), "expires_at": ends, "id": str(uuid.uuid4()), "user_id": user_id, "given_by": await staff_name(user["user_id"]), "created_at": utcnow()}
    await db.access_overrides.delete_many({"user_id": user_id, "permission": body.permission})  # the newest rule replaces the older one
    try:
        await db.access_overrides.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="Someone else just changed this. Open the page again.")
    until = f" until {ends.astimezone(INDIA):%d %b %Y, %I:%M %p}" if ends else ""
    await log(user["user_id"], f"{'Gave' if body.effect == 'allow' else 'Blocked'} “{said(body.permission)}” for {await staff_name(user_id)}{until}: {body.reason}", "access", user_id)
    return await _out(doc)


@router.delete("/overrides/{override_id}", status_code=204)
async def remove_override(override_id: str, user: dict = Depends(owner_only)):
    o = await db.access_overrides.find_one_and_delete({"id": override_id})
    if not o:
        raise HTTPException(status_code=404, detail="This rule is gone already")
    await log(user["user_id"], f"Removed the special rule “{said(o['permission'])}” for {await staff_name(o['user_id'])}", "access", o["user_id"])


@router.post("/users/{user_id}/reset", status_code=204)
async def reset_user(user_id: str, user: dict = Depends(owner_only)):
    """Back to exactly what the role gives."""
    await _staff(user, user_id)
    await db.access_overrides.delete_many({"user_id": user_id})
    await db.employees.update_one({"user_id": user_id}, {"$set": {"extra_departments": []}})
    await log(user["user_id"], f"Reset the access of {await staff_name(user_id)}", "access", user_id)


@router.put("/users/{user_id}/departments", status_code=204)
async def extra_departments(user_id: str, body: DepartmentAccess, user: dict = Depends(owner_only)):
    """Lets one person see employees of other departments too. They still need permission to see employees."""
    await _staff(user, user_id)
    names = {d["id"]: d["name"] async for d in db.departments.find({"id": {"$in": body.department_ids}}, {"_id": 0, "id": 1, "name": 1})}
    if len(names) != len(set(body.department_ids)):
        raise HTTPException(status_code=422, detail="One of these departments does not exist now")
    await db.employees.update_one({"user_id": user_id}, {"$set": {"extra_departments": sorted(names)}})
    await log(user["user_id"], f"Other departments for {await staff_name(user_id)}: {', '.join(sorted(names.values())) or 'none'}", "access", user_id)


@router.post("/users/{user_id}/pause", status_code=204)
async def pause(user_id: str, body: Reason, user: dict = Depends(owner_only)):
    """They lose the portal at once. Their customer account and their record stay."""
    await _staff(user, user_id)
    done = await db.users.update_one({"user_id": user_id, "work_paused_at": None}, {"$set": {"work_paused_at": utcnow()}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail="This account is paused already")
    await notify(user_id, "cancelled", "Your work account is paused", f"Reason: {body.reason}", "/admin")
    await log(user["user_id"], f"Paused {await staff_name(user_id)}: {body.reason}", "access", user_id)


@router.post("/users/{user_id}/resume", status_code=204)
async def resume(user_id: str, user: dict = Depends(owner_only)):
    await _staff(user, user_id)
    done = await db.users.update_one({"user_id": user_id, "work_paused_at": {"$ne": None}}, {"$unset": {"work_paused_at": ""}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail="This account is not paused")
    await notify(user_id, "confirmed", "Your work account is open again", "You can use the portal now.", "/admin")
    await log(user["user_id"], f"Opened the work account of {await staff_name(user_id)} again", "access", user_id)


# --- Special and temporary access, and history ---
@router.get("/overrides", response_model=list[Override])
async def all_overrides():
    docs = await db.access_overrides.find({"$or": [{"expires_at": None}, {"expires_at": {"$gt": utcnow()}}]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [await _out(o) for o in docs]


@router.get("/history", response_model=list[LogRow])
async def history(user_id: str = Query(default="", max_length=80)):
    docs = await db.admin_log.find({"area": "access", **({"about": user_id} if user_id else {})}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [LogRow(**{**d, "created_at": as_utc(d["created_at"])}) for d in docs]
