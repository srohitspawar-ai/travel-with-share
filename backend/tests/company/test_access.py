"""Every portal page and action against every usual role, then roles and rules the CEO makes."""

from datetime import timedelta

import pytest

from company.catalog import PERMISSIONS, ROLES
from lib.db import db as database
from models.rides import utcnow
from tests.company.conftest import run

PAGES = {
    "/admin/company": "dashboard:view", "/admin/customers": "customers:view", "/admin/customers/customer": "customers:view", "/admin/rides": "rides:view",
    "/admin/parcels": "rides:view", "/admin/reports": "support:view", "/admin/help": "support:view", "/admin/stars": "support:view", "/goods/admin/carriers": "truck_documents:view",
    "/admin/invites": "employees:create", "/admin/log": "audit:view", "/company/employees": "employees:view", "/company/employees.csv": "employees:export",
    "/company/numbers": "employees:view", "/company/departments": "departments:view", "/company/access/roles": "ceo", "/company/access/users": "ceo", "/company/access/users/worker": "ceo",
    "/company/access/overrides": "ceo", "/company/access/history": "ceo", "/company/access/catalog": "ceo",
    "/company/attendance/team?day=2026-12-28": "attendance:view", "/company/attendance.csv?month=2026-12": "attendance:export", "/company/leave/team?month=2026-12": "leave:view",
    "/company/requests?tab=all": "approvals:view", "/company/approval-steps": "approvals:manage",
}
ROLE = {"name": "Night Support", "description": "", "level": 7, "scope": "own", "permissions": ["support:manage"], "active": True}
RULE = {"permission": "rides:view", "effect": "allow", "reason": "Covers for Vijay"}
ACTIONS = [
    ("POST", "/admin/customers/customer/stop", {"note": "abc"}, "customers:manage"), ("POST", "/admin/customers/customer/phones", None, "customers:manage"),
    ("POST", "/admin/customers/customer/message", {"note": "abc"}, "customers:manage"), ("POST", "/admin/help/x", {"reply": "abc"}, "support:manage"), ("DELETE", "/admin/stars/x", None, "support:manage"),
    ("POST", "/goods/admin/carriers/x", {"approve": True}, "truck_documents:approve"), ("POST", "/admin/invites", {"name": "New", "email": "n@x.com", "role": "employee"}, "employees:create"),
    ("PUT", "/company/employees/worker", {"name": "Xy", "role": "employee"}, "employees:edit"), ("DELETE", "/admin/team/worker", None, "employees:delete"),
    ("POST", "/company/departments", {"name": "New"}, "departments:manage"), ("PUT", "/company/teams/x", {"name": "New"}, "departments:manage"), ("DELETE", "/company/departments/x", None, "departments:manage"),
    ("PUT", "/company/office", {"start": "10:00", "end": "18:00", "grace_min": 0, "days_off": []}, "attendance:manage"), ("POST", "/company/holidays", {"day": "2027-01-26", "name": "Republic Day"}, "attendance:manage"),
    ("DELETE", "/company/holidays/2027-01-26", None, "attendance:manage"), ("PUT", "/company/leave/types", {"types": [{"name": "Casual", "days": 5}]}, "leave:manage"),
    ("PUT", "/company/approval-steps/leave", {"steps": [{"approvers": [{"who": "ceo"}]}]}, "approvals:manage"), ("DELETE", "/company/approval-steps/leave", None, "approvals:manage"),
    ("POST", "/company/approval-steps/leave/try", {"steps": [{"approvers": [{"who": "ceo"}]}], "user_id": "worker"}, "approvals:manage"),
    ("POST", "/company/projects", {"name": "New app", "lead_id": "worker"}, "projects:manage"), ("DELETE", "/company/projects/shared", None, "projects:manage"),
    ("POST", "/company/access/roles", ROLE, "ceo"), ("PUT", "/company/access/roles/support", ROLE, "ceo"), ("DELETE", "/company/access/roles/support", None, "ceo"),
    ("POST", "/company/access/users/worker/overrides", RULE, "ceo"), ("DELETE", "/company/access/overrides/x", None, "ceo"), ("POST", "/company/access/users/worker/reset", None, "ceo"),
    ("PUT", "/company/access/users/worker/departments", {"department_ids": []}, "ceo"), ("POST", "/company/access/users/worker/pause", {"reason": "abc"}, "ceo"), ("POST", "/company/access/users/worker/resume", None, "ceo"),
]


@pytest.fixture
def staffed(api):
    """`api`, plus somebody ("tester_one") whose role each test sets, and a plain worker to act on."""
    run(database.users.insert_many([{"user_id": "tester_one", "email": "t1@x.com", "admin_role": "employee", "staff_name": "Tester One"},
                                    {"user_id": "worker", "email": "w@x.com", "admin_role": "intern", "staff_name": "Worker"}]))
    return api


def become(role: str) -> None:
    run(database.users.update_one({"user_id": "tester_one"}, {"$set": {"admin_role": role}}))


@pytest.mark.parametrize("role", list(ROLES))
def test_every_usual_role_opens_exactly_its_pages(staffed, role):
    become(role)
    for path, permission in PAGES.items():
        got = staffed("tester_one", "GET", path).status_code
        assert got == (200 if permission in ROLES[role]["permissions"] else 403), (role, path, got)


@pytest.mark.parametrize("role", list(ROLES))
def test_every_usual_role_does_only_its_work(staffed, role):
    become(role)
    for method, path, body, permission in ACTIONS:
        if permission not in ROLES[role]["permissions"]:
            assert staffed("tester_one", method, path, body).status_code == 403, (role, method, path)
            assert staffed("customer", method, path, body).status_code == 403


def test_ceo_opens_everything_and_customers_nothing(api):
    for path in PAGES:
        path = path.replace("worker", "support")
        assert api("ceo", "GET", path).status_code == 200, path
        assert api("customer", "GET", path).status_code == 403, path
    assert set(api.get("ceo", "/admin/me")["permissions"]) == PERMISSIONS


# --- Roles ---
def test_make_change_and_delete_a_role(api):
    role = api("ceo", "POST", "/company/access/roles", ROLE).json()["id"]
    assert api("ceo", "PUT", "/company/employees/support", {"name": "Sunil", "role": role}).status_code == 200
    me = api.get("support", "/admin/me")
    assert me["role_name"] == "Night Support" and me["permissions"] == ["support:manage", "support:view"], "managing includes seeing"
    assert api("support", "GET", "/admin/customers").status_code == 403
    assert api("ceo", "PUT", f"/company/access/roles/{role}", {**ROLE, "permissions": ["customers:view"]}).status_code == 204
    assert api("support", "GET", "/admin/customers").status_code == 200 and api("support", "GET", "/admin/help").status_code == 403, "works at once"
    assert api("ceo", "DELETE", f"/company/access/roles/{role}").status_code == 409 and api("ceo", "PUT", f"/company/access/roles/{role}", {**ROLE, "active": False}).status_code == 409, "somebody has it"
    api("ceo", "PUT", "/company/employees/support", {"name": "Sunil", "role": "support"})
    assert api("ceo", "DELETE", f"/company/access/roles/{role}").status_code == 204
    said = [r["action"] for r in api.get("ceo", "/company/access/history")]
    assert any("gave Customers: See customers" in a and "took Help and reports: Answer and decide" in a for a in said) and any(a.startswith("Deleted the role") for a in said)


def test_a_usual_role_can_be_changed_and_reset(api):
    usual = next(r for r in api.get("ceo", "/company/access/roles") if r["id"] == "support")
    body = {k: usual[k] for k in ("name", "description", "level", "scope", "active")}
    assert api("ceo", "PUT", "/company/access/roles/support", {**body, "permissions": ["rides:view"]}).status_code == 204
    assert api("support", "GET", "/admin/rides").status_code == 200 and api("support", "GET", "/admin/help").status_code == 403
    assert api("ceo", "DELETE", "/company/access/roles/support").status_code == 204
    assert api("support", "GET", "/admin/rides").status_code == 403 and api("support", "GET", "/admin/help").status_code == 200


@pytest.mark.parametrize("bad,status", [({"permissions": ["everything"]}, 422), ({"name": "ceo"}, 409), ({"name": "hr manager"}, 409), ({"level": 0}, 422), ({"scope": "world"}, 422), ({"department_id": "x"}, 422)])
def test_wrong_roles_are_refused(api, bad, status):
    assert api("ceo", "POST", "/company/access/roles", {**ROLE, **bad}).status_code == status


def test_the_ceo_role_cannot_be_touched(api):
    assert api("ceo", "PUT", "/company/access/roles/owner", ROLE).status_code == 404
    for path in ("overrides", "pause", "reset"):
        body = RULE if path == "overrides" else {"reason": "abc"}
        assert api("ceo", "POST", f"/company/access/users/ceo/{path}", body).status_code == 403


# --- One person ---
def test_give_and_block_for_one_person(api):
    rule = api("ceo", "POST", "/company/access/users/support/overrides", RULE)
    assert rule.status_code == 201 and api("support", "GET", "/admin/rides").status_code == 200
    assert api("ceo", "POST", "/company/access/users/support/overrides", {**RULE, "permission": "customers:view", "effect": "deny"}).status_code == 201
    assert api("support", "GET", "/admin/customers").status_code == 403
    assert api("support", "POST", "/admin/customers/customer/message", {"note": "abc"}).status_code == 403, "blocking view blocks the whole module"
    detail = api.get("ceo", "/company/access/users/support")
    assert len(detail["overrides"]) == 2 and "rides:view" in detail["permissions"] and "customers:manage" not in detail["permissions"] and "customers:manage" in detail["role_permissions"]
    assert api("ceo", "DELETE", f"/company/access/overrides/{rule.json()['id']}").status_code == 204 and api("support", "GET", "/admin/rides").status_code == 403
    assert api("ceo", "POST", "/company/access/users/support/reset").status_code == 204 and api("support", "GET", "/admin/customers").status_code == 200
    assert len(api.get("ceo", "/company/access/history?user_id=support")) == 4


def test_temporary_access_ends_by_itself(api, db):
    ends = (utcnow() + timedelta(hours=1)).isoformat()
    assert api("ceo", "POST", "/company/access/users/support/overrides", {**RULE, "expires_at": ends}).status_code == 201
    assert api("support", "GET", "/admin/rides").status_code == 200 and len(api.get("ceo", "/company/access/overrides")) == 1
    run(db.access_overrides.update_one({"user_id": "support"}, {"$set": {"expires_at": utcnow() - timedelta(seconds=1)}}))
    assert api("support", "GET", "/admin/rides").status_code == 403 and api.get("ceo", "/company/access/overrides") == []
    assert api("ceo", "POST", "/company/access/users/support/overrides", {**RULE, "expires_at": (utcnow() - timedelta(hours=1)).isoformat()}).status_code == 422


def test_pausing_works_at_once(api):
    assert api("ceo", "POST", "/company/access/users/support/pause", {"reason": "On notice"}).status_code == 204
    assert api("support", "GET", "/admin/help").status_code == 403 and api("support", "GET", "/company/me").status_code == 403
    assert api.get("support", "/admin/me") | {"permissions": []} == {"role": None, "role_name": "", "paused": True, "customers": 0, "reports": 0, "help": 0, "documents": 0, "tasks": 0, "approvals": 0, "permissions": []}
    assert next(u for u in api.get("ceo", "/company/access/users") if u["user_id"] == "support")["paused"]
    assert api("ceo", "POST", "/company/access/users/support/pause", {"reason": "again"}).status_code == 409
    assert api("ceo", "POST", "/company/access/users/support/resume").status_code == 204 and api("support", "GET", "/admin/help").status_code == 200


def test_alerts_go_to_whoever_may_read_them(api, db):
    api("ceo", "POST", "/company/access/users/operations/overrides", {**RULE, "permission": "support:view"})
    api("ceo", "POST", "/company/access/users/support/pause", {"reason": "abc"})
    assert api("customer", "POST", "/support/messages", {"text": "I need help please"}).status_code == 201
    assert set(run(db.notifications.distinct("user_id", {"title": {"$regex": "needs help"}}))) == {"ceo", "cofounder", "admin", "operations"}


# --- Reach: own, team, department, company ---
def test_scope_limits_whose_records_are_seen(staffed):
    people = lambda who: {p["user_id"] for p in staffed.get(who, "/company/employees")}  # noqa: E731
    put = lambda who, **k: staffed("ceo", "PUT", f"/company/employees/{who}", {"name": who.title(), **k})  # noqa: E731
    d = {x["name"]: x["id"] for x in staffed.get("ceo", "/company/departments")}
    become("team_leader")
    assert put("worker", role="intern", manager_id="tester_one").status_code == 200
    assert put("checker", role="checker", manager_id="worker", department_id=d["Documents"]).status_code == 200
    assert people("tester_one") == {"tester_one", "worker", "checker"}, "their people, and the people under those"
    assert staffed("tester_one", "GET", "/company/employees/worker").status_code == 200
    assert staffed("tester_one", "GET", "/company/employees/hr").status_code == 404 and staffed("tester_one", "GET", "/company/employees/nobody").status_code == 404
    assert staffed.get("tester_one", "/company/numbers")["employees"] == 3 and staffed.get("tester_one", "/company/search?q=hr") == []
    assert put("tester_one", role="department_head", department_id=d["Support"]).status_code == 200
    assert people("tester_one") == {"tester_one", "worker", "checker", "support"}
    assert staffed("ceo", "PUT", "/company/access/users/tester_one/departments", {"department_ids": [d["HR"]]}).status_code == 204
    assert "hr" in people("tester_one") and staffed("ceo", "PUT", "/company/access/users/tester_one/departments", {"department_ids": ["x"]}).status_code == 422
    assert len(people("admin")) == 10


def test_download_is_safe_for_spreadsheets(api, db):
    run(db.users.update_one({"user_id": "support"}, {"$set": {"staff_name": '=HYPERLINK("http://x")'}}))
    text = api("hr", "GET", "/company/employees.csv").text
    assert "'=HYPERLINK" in text and text.count("TWS-") == 8
    assert any("Downloaded the employee list" in r["action"] for r in api.get("ceo", "/admin/log"))


def test_search_shows_only_what_the_person_may_open(api):
    kinds = lambda who, q: {h["kind"] for h in api.get(who, f"/company/search?q={q}")}  # noqa: E731
    assert kinds("ceo", "x.com") == {"employee", "customer"} and kinds("hr", "x.com") == {"employee"} and kinds("support", "x.com") == {"customer"} and kinds("employee", "x.com") == set()


SUPPORT = ["customers:manage", "customers:view", "support:manage", "support:view"]


def _link(api, who="ceo", **more):
    return api(who, "POST", "/admin/invites", {"name": "New One", "email": "customer@x.com", "role": "support", **more})


def test_access_chosen_while_adding_a_person(api, db):
    made = _link(api, permissions=["customers:view", "support:view", "support:manage", "truck_documents:approve"]).json()
    assert made["added"] == ["Truck documents: Approve or refuse", "Truck documents: See licence and RC"] and made["blocked"] == ["Customers: Message, stop, see phone numbers"]
    me = api("customer", "POST", f"/admin/join/{made['token']}").json()
    assert me["role"] == "support" and me["permissions"] == ["customers:view", "support:manage", "support:view", "truck_documents:approve", "truck_documents:view"]
    assert api("customer", "GET", "/goods/admin/carriers").status_code == 200
    detail = api.get("ceo", "/company/access/users/customer")
    assert detail["special"] == 3 and {o["given_by"] for o in detail["overrides"]} == {"Ceo ceo@x.com"}
    assert "blocked Customers: Message" in api.get("ceo", "/company/access/history?user_id=customer")[0]["action"]
    assert api.get("support", "/admin/me")["permissions"] == SUPPORT, "nobody else with this role changes"


def test_same_as_the_role_leaves_no_special_access(api):
    for more in ({}, {"permissions": SUPPORT}):
        made = _link(api, **more).json()
        assert made["added"] == made["blocked"] == []
    assert api("customer", "POST", f"/admin/join/{made['token']}").json()["permissions"] == SUPPORT
    assert api.get("ceo", "/company/access/users/customer")["special"] == 0


def test_everything_can_be_turned_off(api):
    token = _link(api, permissions=[]).json()["token"]
    me = api("customer", "POST", f"/admin/join/{token}").json()
    assert me["role"] == "support" and me["permissions"] == []


def test_only_the_ceo_chooses_access_and_nobody_replaces_that_link(api):
    assert _link(api, "admin", permissions=SUPPORT).status_code == 403
    assert _link(api, permissions=["money:print"]).status_code == 422
    token = _link(api, permissions=["support:view"]).json()["token"]
    assert _link(api, "admin").status_code == 403, "a fresh link would give back what was blocked"
    assert api("admin", "DELETE", f"/admin/invites/{token}").status_code == 403
    assert _link(api).status_code == 201 and _link(api, "admin").status_code == 201
