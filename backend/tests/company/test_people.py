import pytest

from models.rides import utcnow

from tests.company.conftest import run


def record(**k):
    return {"name": "Sunil", "role": "support", "title": "Support lead", "department_id": None, "team_id": None, "manager_id": "admin", "joined_on": "2026-12-01", **k}


def department(api, name):
    return next(d for d in api.get("ceo", "/company/departments") if d["name"] == name)


def test_first_run_gives_everyone_a_record_in_a_department(api):
    people = {p["user_id"]: p for p in api.get("ceo", "/company/employees")}
    assert set(people) == {"ceo", "cofounder", "admin", "hr", "support", "checker", "operations", "employee"}
    assert people["support"]["department_id"] == department(api, "Support")["id"] and people["support"]["manager"]["user_id"] == "ceo" and people["ceo"]["manager"] is None
    assert len({p["code"] for p in people.values()}) == 8 and all(p["code"].startswith("TWS-") for p in people.values())
    assert "customer" not in people


def test_change_an_employee(api):
    hr = department(api, "HR")["id"]
    team = api("admin", "POST", f"/company/departments/{hr}/teams", {"name": "Hiring", "lead_id": "support"}).json()["id"]
    r = api("admin", "PUT", "/company/employees/support", record(department_id=hr, team_id=team, role="employee"))
    assert r.status_code == 200, r.text
    row = r.json()
    assert (row["name"], row["title"], row["role"], row["department_id"], row["team_id"], row["manager"]["user_id"], row["joined_on"]) == ("Sunil", "Support lead", "employee", hr, team, "admin", "2026-12-01")
    assert api("support", "GET", "/admin/help").status_code == 403, "the old role stops at once"
    assert [p["user_id"] for p in api.get("hr", "/company/employees/admin")["reports"]] == ["support"]
    assert any("role Support Executive to Employee" in x["action"] for x in api.get("ceo", "/admin/log"))


@pytest.mark.parametrize("bad", [{"manager_id": "customer"}, {"manager_id": "support"}, {"department_id": "nowhere"}, {"team_id": "nowhere"}, {"name": " "}, {"role": "owner"}, {"role": "nonsense"}, {"joined_on": "yesterday"}])
def test_wrong_details_are_refused(api, bad):
    assert api("ceo", "PUT", "/company/employees/support", record(**bad)).status_code == 422


def test_managers_cannot_form_a_circle(api):
    assert api("ceo", "PUT", "/company/employees/checker", record(name="Meena", role="checker", manager_id="support")).status_code == 200
    r = api("ceo", "PUT", "/company/employees/support", record(manager_id="checker"))
    assert r.status_code == 422 and "already reports" in r.json()["detail"]


def test_nobody_manages_people_at_or_above_their_level(api):
    assert api("admin", "PUT", "/company/employees/cofounder", record(role="support")).status_code == 403
    assert api("admin", "PUT", "/company/employees/support", record(role="admin")).status_code == 403
    assert api("admin", "PUT", "/company/employees/admin", record(role="admin")).status_code == 403, "not your own record"
    assert api("cofounder", "PUT", "/company/employees/support", record(role="cofounder")).status_code == 403
    assert api("cofounder", "PUT", "/company/employees/support", record(role="admin")).status_code == 200
    for who in ("cofounder", "admin"):
        assert api(who, "PUT", "/company/employees/ceo", record()).status_code == 403
        assert api(who, "DELETE", "/admin/team/ceo").status_code == 403
    assert api("ceo", "PUT", "/company/employees/customer", record()).status_code == 404


def test_nobody_gives_more_than_they_have(api):
    """HR may give plain roles, but not Support: that role does things HR cannot."""
    assert api("hr", "PUT", "/company/employees/employee", record(name="Emp", role="developer")).status_code == 200
    r = api("hr", "PUT", "/company/employees/employee", record(name="Emp", role="support"))
    assert r.status_code == 403 and "more than you" in r.json()["detail"]
    assert api("hr", "POST", "/admin/invites", {"name": "New", "email": "new@y.com", "role": "support"}).status_code == 403
    assert api("hr", "PUT", "/company/employees/support", record()).status_code == 200, "the record can change while the role stays"
    given = {r["id"] for r in api.get("hr", "/company/role-choices")}
    assert {"developer", "employee", "hr_executive"} <= given and not {"support", "admin", "hr", "cofounder"} & given
    assert api.get("support", "/company/role-choices") == [] and "cofounder" in {r["id"] for r in api.get("ceo", "/company/role-choices")}


def test_leaving_moves_their_people_up_and_stops_access(api, db):
    api("ceo", "PUT", "/company/employees/support", record(manager_id="admin"))
    api("ceo", "PUT", "/company/employees/checker", record(name="Meena", role="checker", manager_id="support"))
    d = department(api, "Support")
    api("ceo", "PUT", f"/company/departments/{d['id']}", {"name": "Support", "head_id": "support"})
    code = next(p["code"] for p in api.get("ceo", "/company/employees") if p["user_id"] == "support")
    assert api("admin", "DELETE", "/admin/team/support").status_code == 204
    assert api("support", "GET", "/admin/help").status_code == 403
    assert api.get("ceo", "/company/employees/checker")["manager"]["user_id"] == "admin"
    assert department(api, "Support")["head_id"] is None and department(api, "Support")["people"] == 0
    assert run(db.employees.find_one({"user_id": "support"}))["status"] == "left"
    # Coming back: same number, new link.
    token = api("admin", "POST", "/admin/invites", {"name": "Sunil", "email": "support@x.com", "role": "support"}).json()["token"]
    assert api("support", "POST", f"/admin/join/{token}").status_code == 200
    back = api.get("ceo", "/company/employees/support")
    assert back["code"] == code and back["manager"]["user_id"] == "admin"


def test_departments(api):
    assert api("admin", "POST", "/company/departments", {"name": "Finance", "head_id": "hr"}).status_code == 201
    assert api("admin", "POST", "/company/departments", {"name": " finance "}).status_code == 409
    assert api("admin", "POST", "/company/departments", {"name": "Sales", "head_id": "customer"}).status_code == 422
    assert api("admin", "DELETE", f"/company/departments/{department(api, 'Support')['id']}").status_code == 409, "people are in it"
    f = department(api, "Finance")
    assert api("admin", "POST", f"/company/departments/{f['id']}/teams", {"name": "Bills"}).status_code == 201
    assert api("admin", "POST", f"/company/departments/{f['id']}/teams", {"name": "bills"}).status_code == 409
    team = department(api, "Finance")["teams"][0]
    assert api("admin", "PUT", f"/company/teams/{team['id']}", {"name": "Accounts", "lead_id": "hr"}).status_code == 204
    assert department(api, "Finance")["teams"][0] == {"id": team["id"], "name": "Accounts", "lead_id": "hr"}
    assert api("admin", "DELETE", f"/company/departments/{f['id']}").status_code == 204
    assert "Finance" not in [d["name"] for d in api.get("ceo", "/company/departments")]


def test_invites_follow_rank(api):
    new = lambda who, role: api(who, "POST", "/admin/invites", {"name": "New One", "email": f"{who}{role}@y.com", "role": role}).status_code  # noqa: E731
    assert new("ceo", "cofounder") == 201 and new("cofounder", "admin") == 201 and new("admin", "employee") == 201
    assert new("cofounder", "cofounder") == 403 and new("admin", "admin") == 403 and new("ceo", "owner") == 422 and new("ceo", "nonsense") == 422
    assert len(api.get("ceo", "/admin/invites")) == 3 and len(api.get("cofounder", "/admin/invites")) == 2 and len(api.get("admin", "/admin/invites")) == 1


def test_own_page_and_history(api):
    me = api.get("employee", "/company/me")
    assert me["name"] == "Employee" and me["role_name"] == "Employee" and me["permissions"] == [] and me["manager"]["user_id"] == "ceo"
    api("admin", "PUT", "/company/employees/support", record(role="employee"))
    assert any("role Support Executive to Employee" in h["action"] for h in api.get("admin", "/company/employees/support/history"))
    assert api("employee", "GET", "/company/employees/support/history").status_code == 403


def test_numbers_come_from_the_records(api):
    api("ceo", "PUT", "/company/employees/support", record(joined_on="2020-01-01"))
    n = api.get("ceo", "/company/numbers")
    assert n["employees"] == 8 and n["new_this_month"] == 7 and len(n["joined_by_month"]) == 6 and sum(d["people"] for d in n["by_department"]) == 8


def test_employees_are_not_counted_as_customers(api, db):
    assert api.get("ceo", "/admin/me")["customers"] == api.get("ceo", "/admin/company")["customers"] == 1
    assert [c["user_id"] for c in api.get("ceo", "/admin/customers")["items"]] == ["customer"]
    assert [(h["kind"], h["id"]) for h in api.get("ceo", "/company/search?q=support@x")] == [("employee", "support")]
    run(db.reports.insert_one({"reporter_id": "customer", "reported_id": "support", "reason": "Rude", "created_at": utcnow()}))
    assert [c["user_id"] for c in api.get("ceo", "/admin/customers?show=reported")["items"]] == ["support"]


def test_the_ceo_can_change_their_own_name_but_not_their_role(api, db):
    assert api.get("ceo", "/company/employees/ceo")["can_change"] is True
    assert api("ceo", "PUT", "/company/employees/ceo", record(name="Rohit", role="owner", title="Founder", manager_id=None)).status_code == 200
    me = api.get("ceo", "/company/me")
    assert (me["name"], me["title"], me["role"]) == ("Rohit", "Founder", "owner")
    assert api("ceo", "PUT", "/company/employees/ceo", record(role="employee")).status_code == 422
    assert api("ceo", "PUT", "/company/employees/ceo", record(role="owner", manager_id="admin")).status_code == 422
    assert api("cofounder", "PUT", "/company/employees/ceo", record(role="owner")).status_code == 403
    assert api.get("cofounder", "/company/employees/cofounder")["can_change"] is False


def test_refusing_truck_papers(api, db):
    run(db.goods_carriers.insert_one({"user_id": "customer", "name": "Kiran", "status": "pending"}))
    run(db.goods_trips.insert_many([{"id": "old", "carrier_id": "customer", "status": "completed"}, {"id": "now", "carrier_id": "customer", "status": "open"}, {"id": "driving", "carrier_id": "customer", "status": "open", "free_kg": 50}]))
    run(db.parcels.insert_many([{"id": i, "trip_id": t, "carrier_id": "customer", "sender_id": "sender", "what": "Books", "status": s} for i, t, s in (("a", "now", "requested"), ("b", "driving", "picked"), ("c", "old", "delivered"))]))
    decide = lambda **body: api("checker", "POST", "/goods/admin/carriers/customer", body).status_code  # noqa: E731
    assert decide(approve=False) == 422, "the truck owner must be told why"
    assert decide(approve=False, note="RC photo is not clear") == 204
    assert {t["id"]: t["status"] for t in run(db.goods_trips.find({}).to_list(9))} == {"old": "completed", "now": "cancelled", "driving": "open"}
    assert {p["id"]: p["status"] for p in run(db.parcels.find({}).to_list(9))} == {"a": "cancelled", "b": "picked", "c": "delivered"}
    assert run(db.notifications.count_documents({"user_id": "sender"})) == 1
    assert decide(approve=True) == 409, "a second checker with an old page must not undo it"
