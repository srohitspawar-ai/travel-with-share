"""Projects, tasks and bugs. The rules are in company/projects.py."""

import uuid
from datetime import date, datetime, timedelta
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints

from company import projects as rules
from company.access import can, staff_user
from company.models import Name, Person
from company.people import everyone, work_name
from company.projects import KINDS, STATES, event, iso
from lib.admin import log
from lib.db import db
from models.rides import as_utc, utcnow

router = APIRouter(prefix="/company", tags=["projects and tasks"])
State = Literal["todo", "doing", "testing", "done"]
Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class ProjectSave(BaseModel):
    name: Name
    about: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    lead_id: str = Field(max_length=80)
    member_ids: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=100)
    due: Optional[date] = None
    finished: bool = False


class ProjectRow(BaseModel):
    id: str
    name: str
    about: str
    lead: Person
    due: Optional[date]
    finished: bool
    people: int
    total: int
    done: int
    bugs: int  # open ones


class TaskSave(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    details: Text = ""
    kind: Literal["task", "bug", "feature", "design"] = "task"
    priority: Literal["low", "normal", "high"] = "normal"
    person_id: Optional[str] = Field(default=None, max_length=80)
    due: Optional[date] = None


class TaskCreate(TaskSave):
    project_id: Optional[str] = Field(default=None, max_length=60)


class Move(BaseModel):
    status: State


class Said(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class TaskRow(BaseModel):
    id: str
    number: int
    title: str
    kind: str
    priority: str
    status: State
    person: Optional[Person]
    due: Optional[date]
    late: bool
    project_id: Optional[str]
    project: Optional[str]
    can_move: bool


class TaskEvent(BaseModel):
    at: datetime
    who: str
    action: str
    note: Optional[str] = None


class TaskDetail(TaskRow):
    details: str
    created_by: Person
    created_at: datetime
    history: list[TaskEvent]
    can_edit: bool
    can_delete: bool


class ProjectDetail(ProjectRow):
    members: list[Person]  # the lead first
    tasks: list[TaskRow]
    can_manage: bool
    can_delete: bool
    can_add: bool


class _Names:
    """Each name is asked for once per answer."""

    def __init__(self) -> None:
        self.known: dict[str, Person] = {}

    async def __call__(self, uid: Optional[str]) -> Optional[Person]:
        if uid and uid not in self.known:
            self.known[uid] = Person(user_id=uid, name=await work_name(uid))
        return self.known.get(uid or "")


ORDER = {"high": 0, "normal": 1, "low": 2}


def _sorted(tasks: list[dict]) -> list[dict]:
    return sorted(tasks, key=lambda t: (ORDER[t["priority"]], t["due"] or "9999", t["number"]))


async def _task(t: dict, p: Optional[dict], user: dict, names: _Names) -> dict:
    return {**{k: t[k] for k in ("id", "number", "title", "kind", "priority", "status", "due", "project_id")}, "person": await names(t["person_id"]), "late": rules.late(t),
            "project": p["name"] if p else None, "can_move": rules.may_move(t, p, user)}


async def _event(e: dict, names: _Names) -> TaskEvent:
    by, about = await names(e["by"]), await names(e["about"])
    return TaskEvent(at=as_utc(e["at"]), who=by.name if by else "The system", action=e["action"].replace("{}", about.name if about else ""), note=e["note"])


async def _task_detail(t: dict, p: Optional[dict], user: dict) -> TaskDetail:
    names = _Names()
    return TaskDetail(**await _task(t, p, user, names), details=t["details"], created_by=await names(t["created_by"]), created_at=as_utc(t["created_at"]),
                      history=[await _event(e, names) for e in t["history"]], can_edit=rules.may_edit(t, p, user), can_delete=rules.may_delete(t, p, user))


async def _numbers(ids: list[str]) -> dict[str, dict]:
    out = {i: {"total": 0, "done": 0, "bugs": 0} for i in ids}
    async for t in db.work_tasks.find({"project_id": {"$in": ids}}, {"_id": 0, "project_id": 1, "status": 1, "kind": 1}):
        n = out[t["project_id"]]
        n["total"] += 1
        n["done"] += t["status"] == "done"
        n["bugs"] += t["kind"] == "bug" and t["status"] != "done"
    return out


async def _project(p: dict, numbers: dict, names: _Names) -> dict:
    return {"id": p["id"], "name": p["name"], "about": p["about"], "lead": await names(p["lead_id"]), "due": p["due"], "finished": p["finished"], "people": len(p["member_ids"]) + 1, **numbers}


# --- Projects ---
@router.get("/projects", response_model=list[ProjectRow])
async def projects(user: dict = Depends(staff_user)):
    uid = user["user_id"]
    query = {} if "projects:view" in user["permissions"] else {"$or": [{"lead_id": uid}, {"member_ids": uid}]}
    docs = await db.projects.find(query, {"_id": 0}).sort([("finished", 1), ("created_at", -1)]).to_list(200)
    numbers, names = await _numbers([p["id"] for p in docs]), _Names()
    return [await _project(p, numbers[p["id"]], names) for p in docs]


async def _detail(p: dict, user: dict) -> ProjectDetail:
    names = _Names()
    tasks = _sorted(await db.work_tasks.find({"project_id": p["id"]}, {"_id": 0, "history": 0}).to_list(1000))
    numbers = (await _numbers([p["id"]]))[p["id"]]
    return ProjectDetail(**await _project(p, numbers, names), members=[await names(i) for i in (p["lead_id"], *p["member_ids"])], tasks=[await _task(t, p, user, names) for t in tasks],
                         can_manage=rules.runs(p, user), can_delete="projects:manage" in user["permissions"] and not tasks, can_add=rules.in_project(p, user["user_id"]) or rules.runs(p, user))


async def _same_name(name: str, but: str = "") -> None:
    async for p in db.projects.find({"finished": False, "id": {"$ne": but}}, {"_id": 0, "name": 1}):
        if p["name"].casefold() == name.casefold():
            raise HTTPException(status_code=409, detail="There is a project with this name already")


async def _tell_new(p: dict, people: set[str], by: str) -> None:
    for i in people - {by}:
        await rules.notify(i, "request", "You lead a project now" if i == p["lead_id"] else "You are in a project now", p["name"], f"/admin/projects/{p['id']}")


@router.post("/projects", response_model=ProjectDetail, status_code=201)
async def add_project(body: ProjectSave, user: dict = Depends(can("projects:manage"))):
    await _same_name(body.name)
    p = {"id": str(uuid.uuid4()), **body.model_dump(), "due": iso(body.due), "finished": False, "member_ids": await rules.check_members(body.lead_id, body.member_ids), "created_by": user["user_id"], "created_at": utcnow()}
    await db.projects.insert_one(dict(p))
    await log(user["user_id"], f"Made the project {p['name']}")
    await _tell_new(p, {p["lead_id"], *p["member_ids"]}, user["user_id"])
    return await _detail(p, user)


@router.get("/projects/{project_id}", response_model=ProjectDetail)
async def one_project(project_id: str, user: dict = Depends(staff_user)):
    return await _detail(await rules.load_project(project_id, user), user)


@router.put("/projects/{project_id}", response_model=ProjectDetail)
async def change_project(project_id: str, body: ProjectSave, user: dict = Depends(staff_user)):
    old = await rules.load_project(project_id, user)
    if not rules.runs(old, user):
        raise HTTPException(status_code=403, detail="Only the project's leader can change it")
    if not body.finished:
        await _same_name(body.name, project_id)
    change = {**body.model_dump(), "due": iso(body.due), "member_ids": await rules.check_members(body.lead_id, body.member_ids, frozenset((old["lead_id"], *old["member_ids"])))}
    await db.projects.update_one({"id": project_id}, {"$set": change})
    p = {**old, **change}
    was, now = {old["lead_id"], *old["member_ids"]}, {p["lead_id"], *p["member_ids"]}
    if was - now:
        await rules.let_go({"project_id": project_id, "person_id": {"$in": sorted(was - now)}}, "The person is not in the project now, nobody does it")
    await _tell_new(p, now - was | ({p["lead_id"]} if p["lead_id"] != old["lead_id"] else set()), user["user_id"])
    await log(user["user_id"], f"Changed the project {p['name']}" + (": finished" if p["finished"] and not old["finished"] else ": open again" if old["finished"] and not p["finished"] else ""))
    return await _detail(p, user)


@router.delete("/projects/{project_id}", status_code=204)
async def remove_project(project_id: str, user: dict = Depends(can("projects:manage"))):
    p = await rules.load_project(project_id, user)
    if await db.work_tasks.count_documents({"project_id": project_id}):
        raise HTTPException(status_code=409, detail="This project has tasks. Mark it as finished instead.")
    await db.projects.delete_one({"id": project_id})
    await log(user["user_id"], f"Removed the empty project {p['name']}")


# --- Tasks and bugs ---
@router.get("/tasks", response_model=list[TaskRow])
async def tasks(tab: str = Query("mine", pattern="^(mine|given)$"), user: dict = Depends(staff_user)):
    """Open ones, and what was done in the last two weeks."""
    uid = user["user_id"]
    who = {"person_id": uid} if tab == "mine" else {"created_by": uid, "person_id": {"$ne": uid}}
    docs = await db.work_tasks.find({**who, "$or": [{"status": {"$ne": "done"}}, {"done_at": {"$gt": utcnow() - timedelta(days=14)}}]}, {"_id": 0, "history": 0}).to_list(300)
    docs.sort(key=lambda t: (t["status"] == "done", t["due"] or "9999", ORDER[t["priority"]], t["number"]))
    places = {p["id"]: p async for p in db.projects.find({"id": {"$in": list({t["project_id"] for t in docs if t["project_id"]})}}, {"_id": 0})}
    names = _Names()
    return [await _task(t, places.get(t["project_id"]), user, names) for t in docs]


@router.get("/tasks/people", response_model=list[Person])
async def people(user: dict = Depends(staff_user)):
    """Who can be given a task that is not in a project."""
    return [Person(user_id=r["user_id"], name=r["name"]) for r in await everyone(await rules.can_get(None, user)) if not r["paused"]]


@router.post("/tasks", response_model=TaskDetail, status_code=201)
async def add_task(body: TaskCreate, user: dict = Depends(staff_user)):
    p = await rules.load_project(body.project_id, user) if body.project_id else None
    if p and not (rules.in_project(p, user["user_id"]) or rules.runs(p, user)):
        raise HTTPException(status_code=403, detail="Only people in the project can add to it")
    if p and p["finished"]:
        raise HTTPException(status_code=409, detail="This project is finished. Open it again first.")
    await rules.check_person(body.person_id, p, user)
    t = await rules.new_task({**body.model_dump(), "due": iso(body.due), "project_id": p["id"] if p else None}, p, user["user_id"])
    return await _task_detail(t, p, user)


@router.get("/tasks/{task_id}", response_model=TaskDetail)
async def one_task(task_id: str, user: dict = Depends(staff_user)):
    return await _task_detail(*await rules.load_task(task_id, user), user)


@router.put("/tasks/{task_id}", response_model=TaskDetail)
async def change_task(task_id: str, body: TaskSave, user: dict = Depends(staff_user)):
    t, p = await rules.load_task(task_id, user)
    if not rules.may_edit(t, p, user):
        raise HTTPException(status_code=403, detail="Only the person who does it, who gave it, or the leader can change it")
    if body.person_id != t["person_id"]:
        await rules.check_person(body.person_id, p, user)
    change = {**body.model_dump(), "due": iso(body.due), "updated_at": utcnow()}
    said = {"title": "name", "details": "details", "kind": "kind", "priority": "priority", "due": "last day"}
    uid, words = user["user_id"], [w for k, w in said.items() if change[k] != t[k]]
    news = [event(uid, f"Changed the {', '.join(words)}")] if words else []
    given = change["person_id"] != t["person_id"]
    if given:
        news.append(event(uid, "Gave it to {}" if change["person_id"] else "Took it off the person", about=change["person_id"]))
    if news:
        await db.work_tasks.update_one({"id": task_id}, {"$set": change, "$push": {"history": {"$each": news}}})
    t = {**t, **change, "history": [*t["history"], *news]}
    if given and change["person_id"]:
        await rules.tell_person(t, uid)
    return await _task_detail(t, p, user)


@router.post("/tasks/{task_id}/move", response_model=TaskRow)
async def move(task_id: str, body: Move, user: dict = Depends(staff_user)):
    t, p = await rules.load_task(task_id, user)
    uid = user["user_id"]
    if not rules.may_move(t, p, user):
        raise HTTPException(status_code=403, detail="Only people in the project can move it")
    if body.status != t["status"]:
        done = body.status == "done"
        moved = await db.work_tasks.update_one({"id": task_id, "status": t["status"]}, {"$set": {"status": body.status, "done_at": utcnow() if done else None, "updated_at": utcnow()}, "$push": {"history": event(uid, f"Moved it to {STATES[body.status]}")}})
        if not moved.modified_count:
            raise HTTPException(status_code=409, detail="Somebody moved it just now. Look again.")
        if done or (body.status == "testing" and t["kind"] == "bug") or t["status"] == "done":
            title = f"{KINDS[t['kind']]} is done" if done else "Your bug is ready to test" if body.status == "testing" else f"{KINDS[t['kind']]} is open again"
            for to in {t["created_by"], *([t["person_id"]] if t["status"] == "done" else [])}:
                await rules.tell(to, uid, title, t)
        t["status"] = body.status
    return TaskRow(**await _task(t, p, user, _Names()))


@router.post("/tasks/{task_id}/comment", status_code=204)
async def comment(task_id: str, body: Said, user: dict = Depends(staff_user)):
    t, _p = await rules.load_task(task_id, user)
    name = await work_name(user["user_id"])
    await db.work_tasks.update_one({"id": task_id}, {"$push": {"history": event(user["user_id"], "Wrote", body.text)}})
    for to in {t["created_by"], t["person_id"]} - {None, user["user_id"]}:
        await rules.notify(to, "message", f"{name} wrote on a task", f"{t['title']}: {body.text}"[:200], f"/admin/tasks/{task_id}")


@router.delete("/tasks/{task_id}", status_code=204)
async def remove_task(task_id: str, user: dict = Depends(staff_user)):
    t, p = await rules.load_task(task_id, user)
    if not rules.may_delete(t, p, user):
        raise HTTPException(status_code=403, detail="Only the person who added it, or the leader, can remove it")
    await db.work_tasks.delete_one({"id": task_id})
    await log(user["user_id"], f"Removed the task {t['number']}: {t['title']}")
