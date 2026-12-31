"""Projects, tasks and bugs: who sees them, who changes them, and what happens when people come and go."""

from datetime import timedelta

import pytest

from company.catalog import ROLES
from company.office import today
from tests.company.conftest import run


@pytest.fixture
def team(api, db):
    """`operations` leads the project, `employee` and `checker` are in it. `support` reports to `hr` and is outside."""
    run(db.employees.update_one({"user_id": "support"}, {"$set": {"manager_id": "hr"}}))
    r = api("admin", "POST", "/company/projects", {"name": "Customer app", "about": "Version 2", "lead_id": "operations", "member_ids": ["employee", "checker", "operations"], "due": "2030-01-31"})
    assert r.status_code == 201, r.text
    api.project = r.json()
    return api


def add(api, who, code=201, **more):
    r = api(who, "POST", "/company/tasks", {"title": "Faster search", "project_id": api.project["id"], **more})
    assert r.status_code == code, r.text
    return r.json()


def move(api, who, t, status, code=200):
    r = api(who, "POST", f"/company/tasks/{t['id']}/move", {"status": status})
    assert r.status_code == code, r.text


def told(db, who):
    return [n["title"] for n in run(db.notifications.find({"user_id": who}).to_list(99))]


def test_a_project(team, db):
    p = team.project
    assert [m["user_id"] for m in p["members"]] == ["operations", "checker", "employee"] and p["people"] == 3
    assert told(db, "operations") == ["You lead a project now"] and told(db, "employee") == ["You are in a project now"]
    assert [x["name"] for x in team.get("employee", "/company/projects")] == ["Customer app"]
    assert team.get("support", "/company/projects") == [] and team("support", "GET", f"/company/projects/{p['id']}").status_code == 404
    assert team("admin", "POST", "/company/projects", {"name": "customer APP", "lead_id": "hr"}).status_code == 409
    assert team("admin", "POST", "/company/projects", {"name": "Other", "lead_id": "customer"}).status_code == 422


def test_a_bug_from_report_to_done(team, db):
    bug = add(team, "checker", kind="bug", priority="high", title="Seat count is wrong", details="After a cancel")
    assert bug["number"] == 1 and bug["person"] is None and "New bug in Customer app" in told(db, "operations")
    body = {k: bug[k] for k in ("title", "details", "kind", "priority", "due")}
    given = team("operations", "PUT", f"/company/tasks/{bug['id']}", {**body, "person_id": "employee"}).json()
    assert given["person"]["user_id"] == "employee" and "Operations gave you a bug" in told(db, "employee")
    move(team, "employee", bug, "doing")
    move(team, "employee", bug, "testing")
    assert "Your bug is ready to test" in told(db, "checker")
    move(team, "checker", bug, "todo")
    move(team, "employee", bug, "done")
    row = team.get("employee", "/company/projects")[0]
    assert (row["total"], row["done"], row["bugs"]) == (1, 1, 0) and "Bug is done" in told(db, "checker")
    move(team, "checker", bug, "doing")
    assert "Bug is open again" in told(db, "employee")
    history = team.get("checker", f"/company/tasks/{bug['id']}")["history"]
    assert [e["action"] for e in history][:3] == ["Reported the bug", "Gave it to Employee", "Moved it to Doing"]


def test_people_outside_see_and_change_nothing(team):
    t = add(team, "employee")
    for method, path, body in (("GET", "", None), ("PUT", "", {"title": "Other"}), ("POST", "/move", {"status": "done"}), ("POST", "/comment", {"text": "Hi"}), ("DELETE", "", None)):
        assert team("support", method, f"/company/tasks/{t['id']}{path}", body).status_code == 404
        assert team("customer", method, f"/company/tasks/{t['id']}{path}", body).status_code == 403
    add(team, "support", code=404)


def test_only_the_right_people_edit_and_remove(team):
    t = add(team, "operations", person_id="employee")
    edit = lambda who: team(who, "PUT", f"/company/tasks/{t['id']}", {"title": "New name", "person_id": "employee"}).status_code  # noqa: E731
    remove = lambda who: team(who, "DELETE", f"/company/tasks/{t['id']}").status_code  # noqa: E731
    assert (edit("checker"), edit("employee"), remove("employee"), remove("checker")) == (403, 200, 403, 403)
    move(team, "checker", t, "doing")
    assert remove("operations") == 204 and team("employee", "GET", f"/company/tasks/{t['id']}").status_code == 404


def test_a_task_in_a_project_goes_to_its_people(team):
    add(team, "employee", code=422, person_id="hr")
    add(team, "employee", code=422, person_id="customer")
    add(team, "employee", code=422, title="ab")
    assert add(team, "employee", person_id="checker")["person"]["name"] == "Checker"


def test_a_task_without_a_project(team):
    free = {"project_id": None}
    mine = add(team, "support", person_id="support", **free)
    add(team, "support", code=422, person_id="hr", **free)
    add(team, "support", code=422, **free)
    given = add(team, "hr", person_id="support", title="Call ten customers", **free)
    assert {t["id"] for t in team.get("support", "/company/tasks")} == {mine["id"], given["id"]}
    assert [t["id"] for t in team.get("hr", "/company/tasks?tab=given")] == [given["id"]]
    assert team("hr", "GET", f"/company/tasks/{mine['id']}").status_code == 200, "HR sees the whole company"
    assert team("employee", "GET", f"/company/tasks/{mine['id']}").status_code == 404
    assert [p["user_id"] for p in team.get("support", "/company/tasks/people")] == ["support"] and len(team.get("hr", "/company/tasks/people")) == 8


def test_late_and_for_today(team):
    day = lambda n: (today() + timedelta(days=n)).isoformat()  # noqa: E731
    late = add(team, "operations", person_id="employee", due=day(-1))
    add(team, "operations", person_id="employee", due=day(0))
    add(team, "operations", person_id="employee", due=day(1))
    add(team, "operations", person_id="employee")
    count = lambda: team.get("employee", "/admin/me")["tasks"]  # noqa: E731
    assert count() == 2 and [t["late"] for t in team.get("employee", "/company/tasks")] == [True, False, False, False]
    move(team, "employee", late, "done")
    assert count() == 1 and team.get("employee", "/company/tasks")[-1]["id"] == late["id"]


def save(api, who="operations", **more):
    p = api.project
    return api(who, "PUT", f"/company/projects/{p['id']}", {"name": p["name"], "lead_id": "operations", "member_ids": ["employee", "checker"], **more})


def test_taking_somebody_out_of_a_project(team):
    t = add(team, "operations", person_id="employee")
    assert save(team, "employee").status_code == 403
    assert save(team, member_ids=["checker"]).status_code == 200
    assert team.get("operations", f"/company/tasks/{t['id']}")["person"] is None
    assert team("employee", "GET", f"/company/projects/{team.project['id']}").status_code == 404


def test_finishing_a_project(team):
    add(team, "employee")
    assert team("admin", "DELETE", f"/company/projects/{team.project['id']}").status_code == 409
    assert save(team, finished=True).json()["finished"] is True
    add(team, "employee", code=409)
    assert save(team, finished=False).status_code == 200
    add(team, "employee")


def test_when_somebody_leaves(team, db):
    inside, alone = add(team, "operations", person_id="employee"), add(team, "hr", person_id="support", project_id=None)
    assert team("ceo", "DELETE", "/admin/team/employee").status_code == 204
    assert team.get("operations", f"/company/tasks/{inside['id']}")["person"] is None
    assert team("ceo", "DELETE", "/admin/team/support").status_code == 204
    assert team.get("hr", f"/company/tasks/{alone['id']}")["person"]["user_id"] == "hr" and "Support left" in told(db, "hr")
    assert team("ceo", "DELETE", "/admin/team/operations").status_code == 204
    p = team.get("ceo", f"/company/projects/{team.project['id']}")
    assert p["lead"]["user_id"] == "ceo" and [m["user_id"] for m in p["members"]] == ["ceo", "checker"]


def test_messages_on_a_task(team, db):
    t = add(team, "operations", person_id="employee")
    assert team("checker", "POST", f"/company/tasks/{t['id']}/comment", {"text": "I can help"}).status_code == 204
    assert "Checker wrote on a task" in told(db, "employee") and "Checker wrote on a task" in told(db, "operations")
    assert team.get("employee", f"/company/tasks/{t['id']}")["history"][-1]["note"] == "I can help"


@pytest.mark.parametrize("role", list(ROLES))
def test_who_may_open_and_change_any_project(team, db, role):
    run(db.users.update_one({"user_id": "support"}, {"$set": {"admin_role": role}}))
    may = "projects:manage" in ROLES[role]["permissions"]
    assert team("support", "GET", f"/company/projects/{team.project['id']}").status_code == (200 if may else 404)
    assert save(team, "support").status_code == (200 if may else 404)
    assert len(team.get("support", "/company/projects")) == int(may)


def test_a_paused_member_does_not_block_changes(team):
    assert team("ceo", "POST", "/company/access/users/employee/pause", {"reason": "Long leave"}).status_code < 300
    assert save(team, about="New words").status_code == 200
    assert save(team, member_ids=["employee", "checker", "support"]).status_code == 200
    add(team, "operations", code=422, person_id="employee")


def test_deleting_an_account_removes_what_they_wrote(team, db):
    t = add(team, "operations", person_id="employee")
    team("employee", "POST", f"/company/tasks/{t['id']}/comment", {"text": "My phone is private-number"})
    assert team("employee", "POST", "/me/delete-account").status_code == 200
    seen = team.get("operations", f"/company/tasks/{t['id']}")
    assert seen["person"] is None and "private-number" not in str(seen) and "Employee" not in str(seen), seen
