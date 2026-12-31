"""Employees, departments and teams. Access management is in access_routes.py. All answers come from the database; nothing here is sample data."""

import csv
import io
import re
import uuid
from contextlib import suppress

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.errors import DuplicateKeyError

from company.access import NOT_ON_TEAM, OWNER, all_roles, can, check_grant, check_level, role_doc, role_of, staff_user
from company.models import Department, DepartmentSave, Employee, EmployeeDetail, EmployeeUpdate, Hit, LogRow, Me, Numbers, RoleChoice, Team, TeamSave
from company.people import check_active, check_no_loop, ensure_employee, everyone, work_name
from company.scope import visible_ids
from lib.admin import log, name_of
from lib.db import db
from models.rides import as_utc, utcnow
from company.admin_routes import find_customers

router = APIRouter(prefix="/company", tags=["company"])


# --- The person who is signed in ---
@router.get("/me", response_model=Me)
async def me(user: dict = Depends(staff_user)):
    uid = user["user_id"]
    row = next(r for r in await everyone({uid}))
    department = await db.departments.find_one({"id": row["department_id"]}, {"_id": 0, "name": 1}) if row["department_id"] else None
    team = await db.teams.find_one({"id": row["team_id"]}, {"_id": 0, "name": 1}) if row["team_id"] else None
    return Me(**{**row, "scope": user["scope"], "permissions": sorted(user["permissions"])}, department=department and department["name"], team=team and team["name"],
              team_size=await db.employees.count_documents({"manager_id": uid, "status": "active"}))


@router.get("/search", response_model=list[Hit])
async def search(q: str = Query(min_length=2, max_length=60), user: dict = Depends(staff_user)):
    """Looks only in what this person may open."""
    hits, word = [], q.strip().lower()
    if "employees:view" in user["permissions"]:
        rows = await everyone(await visible_ids(user))
        hits += [Hit(kind="employee", id=r["user_id"], name=r["name"], text=f"{r['code']}, {r['title'] or r['role_name']}") for r in rows
                 if any(word in (r[k] or "").lower() for k in ("name", "code", "email", "title"))][:6]
    if "customers:view" in user["permissions"]:
        docs = await db.users.find({"$and": [NOT_ON_TEAM, await find_customers(q.strip())]}, {"_id": 0, "user_id": 1, "email": 1}).to_list(6)
        hits += [Hit(kind="customer", id=d["user_id"], name=await name_of(d["user_id"]), text=d.get("email") or "Customer") for d in docs]
    return hits


@router.get("/numbers", response_model=Numbers)
async def numbers(user: dict = Depends(can("employees:view"))):
    """About the people this person may see."""
    rows = await everyone(await visible_ids(user))
    names = {d["id"]: d["name"] async for d in db.departments.find({}, {"_id": 0, "id": 1, "name": 1})}
    today = utcnow().date()
    months = [((today.year * 12 + today.month - 1 - back) // 12, (today.year * 12 + today.month - 1 - back) % 12 + 1) for back in range(5, -1, -1)]
    keys = [f"{y}-{m:02d}" for y, m in months]
    joined = [(r["joined_on"] or "")[:7] for r in rows]
    counts: dict[str, int] = {}
    for r in rows:
        label = names.get(r["department_id"], "No department")
        counts[label] = counts.get(label, 0) + 1
    return Numbers(employees=len(rows), new_this_month=joined.count(keys[-1]), paused=sum(r["paused"] for r in rows),
                   open_invites=await db.admin_invites.count_documents({"expires_at": {"$gt": utcnow()}}) if "employees:create" in user["permissions"] else 0,
                   by_department=[{"name": k, "people": v} for k, v in sorted(counts.items(), key=lambda x: -x[1])],
                   joined_by_month=[{"month": k, "people": joined.count(k)} for k in keys])


# --- Employees ---
@router.get("/employees", response_model=list[Employee])
async def employees(user: dict = Depends(can("employees:view"))):
    return await everyone(await visible_ids(user))


def _safe(cell) -> str:
    """A spreadsheet runs text that starts with these signs as a formula."""
    text = str(cell or "")
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/employees.csv")
async def download_employees(user: dict = Depends(can("employees:export"))) -> Response:
    rows = await everyone(await visible_ids(user))
    names = {d["id"]: d["name"] async for d in db.departments.find({}, {"_id": 0, "id": 1, "name": 1})}
    out = io.StringIO()
    sheet = csv.writer(out)
    sheet.writerow(["Number", "Name", "Email", "Role", "Job title", "Department", "Manager", "Joined", "Status"])
    for r in rows:
        sheet.writerow([_safe(c) for c in (r["code"], r["name"], r["email"], r["role_name"], r["title"], names.get(r["department_id"]), (r["manager"] or {}).get("name"), r["joined_on"], "Paused" if r["paused"] else "Active")])
    await log(user["user_id"], f"Downloaded the employee list ({len(rows)} people)", "access")
    return Response("\ufeff" + out.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="employees.csv"'})


@router.get("/role-choices", response_model=list[RoleChoice])
async def role_choices(user: dict = Depends(staff_user)):
    """Roles this person may give to somebody."""
    if not {"employees:create", "employees:edit"} & user["permissions"]:
        return []
    out = []
    for r in sorted((await all_roles()).values(), key=lambda r: (r["level"], r["name"])):
        with suppress(HTTPException):
            await check_grant(user, r["id"])
            out.append(RoleChoice(id=r["id"], name=r["name"]))
    return out


async def _may_change(user: dict, row: dict) -> bool:
    if "employees:edit" not in user["permissions"]:
        return False
    if row["user_id"] == user["user_id"]:
        return user["role"] == OWNER  # nobody is above the CEO
    with suppress(HTTPException):
        await check_level(user, row["role"])
        return True
    return False


async def _visible(user: dict, user_id: str) -> dict:
    """Someone outside this person's reach looks the same as someone who does not exist."""
    row = next(iter(await everyone({user_id})), None)
    reach = await visible_ids(user)
    if not row or (reach is not None and user_id not in reach):
        raise HTTPException(status_code=404, detail="This person is not on your list")
    return row


@router.get("/employees/{user_id}", response_model=EmployeeDetail)
async def employee(user_id: str, user: dict = Depends(can("employees:view"))):
    row = await _visible(user, user_id)
    under = [{"user_id": r["user_id"], "name": r["name"]} for r in await everyone(await visible_ids(user)) if r["manager"] and r["manager"]["user_id"] == user_id]
    return EmployeeDetail(**row, can_change=await _may_change(user, row), reports=under)


@router.get("/employees/{user_id}/history", response_model=list[LogRow])
async def history(user_id: str, user: dict = Depends(can("employees:view"))):
    if "audit:view" not in user["permissions"] and "employees:edit" not in user["permissions"]:
        raise HTTPException(status_code=403, detail="This is not part of your work. Ask your admin.")
    await _visible(user, user_id)
    docs = await db.admin_log.find({"about": user_id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return [LogRow(**{**d, "created_at": as_utc(d["created_at"])}) for d in docs]


@router.put("/employees/{user_id}", response_model=EmployeeDetail)
async def change_employee(user_id: str, body: EmployeeUpdate, user: dict = Depends(can("employees:edit"))):
    await _visible(user, user_id)
    now_role = await role_of(user_id)
    mine = user_id == user["user_id"]
    if mine and now_role != OWNER:
        raise HTTPException(status_code=403, detail="Ask someone above you to change your own record")
    if mine and (body.role != OWNER or body.manager_id):
        raise HTTPException(status_code=422, detail="The CEO keeps this role and reports to nobody")
    if not mine:
        await check_level(user, now_role)
    if body.role != now_role:
        await check_grant(user, body.role)
    await check_active(body.manager_id, "manager")
    await check_no_loop(user_id, body.manager_id)
    if body.department_id and not await db.departments.find_one({"id": body.department_id}, {"_id": 1}):
        raise HTTPException(status_code=422, detail="This department does not exist now")
    if body.team_id and not await db.teams.find_one({"id": body.team_id, "department_id": body.department_id}, {"_id": 1}):
        raise HTTPException(status_code=422, detail="This team is not in that department")
    await ensure_employee(user_id)
    # Only while they still work here: somebody may be removing them at this moment.
    kept = await db.users.update_one({"user_id": user_id, "is_admin": True}, {"$set": {"staff_name": body.name}}) if mine else await db.users.update_one(
        {"user_id": user_id, "admin_role": now_role}, {"$set": {"admin_role": body.role, "staff_name": body.name}})
    if not kept.matched_count:
        raise HTTPException(status_code=409, detail="Someone else just changed this person. Open the page again.")
    await db.employees.update_one({"user_id": user_id}, {"$set": {
        "title": body.title, "department_id": body.department_id, "team_id": body.team_id, "manager_id": body.manager_id,
        "joined_on": body.joined_on.isoformat() if body.joined_on else None}})
    await log(user["user_id"], f"Changed the record of {body.name}" + (f": role {(await role_doc(now_role) or {}).get('name', now_role)} to {(await role_doc(body.role))['name']}" if body.role != now_role else ""), "access" if body.role != now_role else "", user_id)
    return await employee(user_id, user)


# --- Departments and teams ---
async def _same_name(collection, name: str, but: str = "", **where) -> None:
    if await collection.find_one({**where, "name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}, "id": {"$ne": but}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="This name is used already")


@router.get("/departments", response_model=list[Department])
async def departments(_user: dict = Depends(can("departments:view"))):
    counts = {r["_id"]: r["n"] async for r in db.employees.aggregate([{"$match": {"status": "active"}}, {"$group": {"_id": "$department_id", "n": {"$sum": 1}}}])}
    teams: dict[str, list[Team]] = {}
    async for t in db.teams.find({}, {"_id": 0}).sort("name", 1):
        teams.setdefault(t["department_id"], []).append(Team(**t))
    return [Department(**d, people=counts.get(d["id"], 0), teams=teams.get(d["id"], [])) async for d in db.departments.find({}, {"_id": 0}).sort("name", 1)]


@router.post("/departments", status_code=201)
async def add_department(body: DepartmentSave, user: dict = Depends(can("departments:manage"))) -> dict:
    await _same_name(db.departments, body.name)
    await check_active(body.head_id, "head")
    doc = {"id": str(uuid.uuid4()), "name": body.name, "head_id": body.head_id, "created_at": utcnow()}
    try:
        await db.departments.insert_one(dict(doc))
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="This name is used already")
    await log(user["user_id"], f"Added the department {body.name}")
    return {"id": doc["id"]}


@router.put("/departments/{department_id}", status_code=204)
async def change_department(department_id: str, body: DepartmentSave, user: dict = Depends(can("departments:manage"))):
    await _same_name(db.departments, body.name, department_id)
    await check_active(body.head_id, "head")
    done = await db.departments.update_one({"id": department_id}, {"$set": {"name": body.name, "head_id": body.head_id}})
    if not done.matched_count:
        raise HTTPException(status_code=404, detail="Department not found")
    await log(user["user_id"], f"Changed the department {body.name}" + (f", head {await work_name(body.head_id)}" if body.head_id else ""))


@router.delete("/departments/{department_id}", status_code=204)
async def remove_department(department_id: str, user: dict = Depends(can("departments:manage"))):
    if await db.employees.find_one({"department_id": department_id, "status": "active"}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="People are still in this department. Move them first.")
    d = await db.departments.find_one_and_delete({"id": department_id})
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    await db.teams.delete_many({"department_id": department_id})
    await db.employees.update_many({"department_id": department_id}, {"$set": {"department_id": None, "team_id": None}})
    await log(user["user_id"], f"Removed the department {d['name']}")


@router.post("/departments/{department_id}/teams", status_code=201)
async def add_team(department_id: str, body: TeamSave, user: dict = Depends(can("departments:manage"))) -> dict:
    if not await db.departments.find_one({"id": department_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Department not found")
    await _same_name(db.teams, body.name, department_id=department_id)
    await check_active(body.lead_id, "lead")
    team_id = str(uuid.uuid4())
    await db.teams.insert_one({"id": team_id, "department_id": department_id, "name": body.name, "lead_id": body.lead_id, "created_at": utcnow()})
    await log(user["user_id"], f"Added the team {body.name}")
    return {"id": team_id}


@router.put("/teams/{team_id}", status_code=204)
async def change_team(team_id: str, body: TeamSave, user: dict = Depends(can("departments:manage"))):
    t = await db.teams.find_one({"id": team_id}, {"_id": 0, "department_id": 1})
    if not t:
        raise HTTPException(status_code=404, detail="Team not found")
    await _same_name(db.teams, body.name, team_id, department_id=t["department_id"])
    await check_active(body.lead_id, "lead")
    await db.teams.update_one({"id": team_id}, {"$set": {"name": body.name, "lead_id": body.lead_id}})
    await log(user["user_id"], f"Changed the team {body.name}")


@router.delete("/teams/{team_id}", status_code=204)
async def remove_team(team_id: str, user: dict = Depends(can("departments:manage"))):
    """The people stay in the department."""
    t = await db.teams.find_one_and_delete({"id": team_id})
    if not t:
        raise HTTPException(status_code=404, detail="Team not found")
    await db.employees.update_many({"team_id": team_id}, {"$set": {"team_id": None}})
    await log(user["user_id"], f"Removed the team {t['name']}")
