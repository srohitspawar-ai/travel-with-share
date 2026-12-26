"""Requests, approval steps, leave and attendance."""

from datetime import date, timedelta

import pytest

from company import attendance
from models.rides import as_utc, utcnow
from tests.company.conftest import run

MONDAY = date(2027, 1, 4)


@pytest.fixture
def work(api, db, monkeypatch):
    """Monday 4 January 2027, 10:00 in India. `support` reports to `admin`; `hr` is the HR manager."""
    clock = {"now": attendance.at(MONDAY, "10:00")}

    def now():
        return as_utc(clock["now"])

    for name in ("company.office", "company.attendance", "company.kinds", "company.approvals", "company.work_routes"):
        monkeypatch.setattr(f"{name}.utcnow", now)
    run(db.company_settings.update_one({"_id": "office"}, {"$set": {"started_on": "2027-01-01"}}))
    run(db.employees.update_many({}, {"$set": {"joined_on": "2026-12-01"}}))
    run(db.employees.update_one({"user_id": "support"}, {"$set": {"manager_id": "admin"}}))
    api.set = lambda day, at: clock.update(now=attendance.at(day, at))
    return api


def leave(api, who="support", start="2027-01-05", end="2027-01-06", code=201, **more):
    r = api(who, "POST", "/company/requests", {"kind": "leave", "data": {"type": "casual", "start": start, "end": end, "reason": "Family function", **more}})
    assert r.status_code == code, r.text
    return r.json()


def answer(api, who, r, action="approve", note="", code=200, round=1):
    got = api(who, "POST", f"/company/requests/{r['id']}/decide", {"action": action, "note": note, "round": round})
    assert got.status_code == code, got.text
    return got.json()


def waiting(api, who):
    rows = [r["id"] for r in api.get(who, "/company/requests?tab=waiting")]
    assert len(rows) == api.get(who, "/admin/me")["approvals"]
    return rows


def left(api, who="support", kind="casual"):
    return next(t for t in api.get(who, "/company/leave") if t["id"] == kind)


# --- Leave through the usual steps ---
def test_short_leave_needs_only_the_manager(work, db):
    r = leave(work)
    assert r["title"] == "Casual leave, 2 days, 5 to 6 Jan" and r["waiting_for"] == ["Admin"]
    assert waiting(work, "admin") == [r["id"]] and waiting(work, "hr") == [] and left(work)["waiting"] == 2
    assert run(db.notifications.count_documents({"user_id": "admin", "link": f"/admin/approvals/{r['id']}"})) == 1
    done = answer(work, "admin", r)
    assert done["status"] == "approved" and [e["action"] for e in done["history"]] == ["Sent", "Approved"]
    assert left(work) == {"id": "casual", "name": "Casual leave", "days": 12, "used": 2, "waiting": 0, "left": 10}
    assert [x["id"] for x in work.get("admin", "/company/requests?tab=done")] == [r["id"]]
    assert any("Approved: Casual leave" in e["action"] for e in work.get("ceo", "/admin/log"))


def test_long_leave_also_needs_hr(work):
    r = leave(work, end="2027-01-08")
    assert answer(work, "admin", r)["waiting_for"] == ["Hr"] and waiting(work, "hr") == [r["id"]]
    answer(work, "admin", r, code=403)
    assert answer(work, "hr", r)["status"] == "approved"


def test_days_off_and_holidays_do_not_count(work):
    assert work("hr", "POST", "/company/holidays", {"day": "2027-01-08", "name": "Local festival"}).status_code == 201
    plan = work("support", "POST", "/company/requests/preview", {"kind": "leave", "data": {"type": "casual", "start": "2027-01-07", "end": "2027-01-11", "reason": "Trip"}}).json()
    assert plan["title"] == "Casual leave, 3 days, 7 to 11 Jan"  # Friday is the holiday, Sunday is off
    assert [s["asked"] for s in plan["steps"]] == [True, True]
    leave(work, start="2027-01-10", end="2027-01-10", code=422)


def test_leave_limits(work):
    leave(work)
    leave(work, code=409)
    leave(work, start="2027-01-06", end="2027-01-07", code=409)
    assert "10 days" in leave(work, start="2027-02-01", end="2027-02-20", code=422)["detail"]
    leave(work, start="2027-02-05", end="2027-02-01", code=422)
    leave(work, start="2027-02-01", end="2027-02-01", type="holiday", code=422)
    leave(work, start="2027-02-01", end="2027-02-01", reason="", code=422)
    leave(work, start="2027-02-01", end="2027-02-20", type="unpaid")
    half = leave(work, start="2027-03-01", end="2027-03-01", half=True)
    assert "half a day" in half["title"] and left(work)["left"] == 9.5


def test_leave_over_new_year_uses_both_years(work, db):
    work.set(date(2027, 12, 20), "10:00")
    leave(work, start="2027-12-30", end="2028-01-04")
    assert left(work)["waiting"] == 2
    assert next(t for t in work.get("support", "/company/leave?year=2028") if t["id"] == "casual")["waiting"] == 3
    work.set(date(2028, 1, 1), "10:00")
    assert left(work)["waiting"] == 3


def test_cancel(work):
    r = leave(work)
    assert work("hr", "POST", f"/company/requests/{r['id']}/cancel").status_code == 409
    answer(work, "admin", r)
    assert work("support", "POST", f"/company/requests/{r['id']}/cancel").status_code == 204 and left(work)["left"] == 12
    again = leave(work)
    answer(work, "admin", again)
    work.set(date(2027, 1, 5), "09:00")
    assert work("support", "POST", f"/company/requests/{again['id']}/cancel").status_code == 409, "it has started"


# --- The engine ---
def test_nobody_answers_their_own_request(work, db):
    run(db.employees.update_one({"user_id": "admin"}, {"$set": {"manager_id": "admin"}}))
    r = leave(work, "admin")
    assert r["waiting_for"] == ["Ceo"] and r["can_decide"] is False
    answer(work, "admin", r, code=403)
    own = leave(work, "ceo")
    assert own["status"] == "approved" and own["history"][-1]["action"] == "Approved by itself, no step was needed"


def test_strangers_see_nothing(work):
    r = leave(work)
    for who in ("employee", "checker"):
        assert work(who, "GET", f"/company/requests/{r['id']}").status_code == 404
        answer(work, who, r, code=404)
    assert work("customer", "GET", "/company/requests").status_code == 403
    assert work("employee", "GET", "/company/requests?tab=all").status_code == 403
    assert work.get("hr", f"/company/requests/{r['id']}")["can_decide"] is False


def test_changes_then_sent_again(work):
    r = leave(work)
    answer(work, "admin", r, "changes", code=422)
    back = answer(work, "admin", r, "changes", "Take one day only")
    assert back["status"] == "changes" and waiting(work, "admin") == []
    data = {**back["data"], "end": "2027-01-05"}
    sent = work("support", "PUT", f"/company/requests/{r['id']}", {"data": data}).json()
    assert sent["status"] == "open" and sent["round"] == 2 and "1 day," in sent["title"]
    answer(work, "admin", r, code=409)  # an old page must not approve the new version
    assert answer(work, "admin", r, round=2)["status"] == "approved"
    assert work("support", "PUT", f"/company/requests/{r['id']}", {"data": data}).status_code == 409


def test_reject_frees_the_days(work):
    r = leave(work)
    assert answer(work, "admin", r, "reject", "Too many people away")["status"] == "rejected"
    assert left(work)["left"] == 12
    leave(work)


def steps(api, kind, *rows, who="ceo", code=200):
    r = api(who, "PUT", f"/company/approval-steps/{kind}", {"steps": list(rows)})
    assert r.status_code == code, r.text
    return r.json()


def step(*who, **more):
    return {"approvers": [{"who": w} if isinstance(w, str) else {"who": w[0], "id": w[1]} for w in who], **more}


def test_two_people_together(work):
    steps(work, "leave", step(("person", "hr"), ("person", "checker")))
    r = leave(work)
    half = answer(work, "hr", r)
    assert half["status"] == "open" and half["waiting_for"] == ["Checker"] and waiting(work, "hr") == []
    assert answer(work, "checker", r)["status"] == "approved"
    steps(work, "leave", step(("person", "hr"), ("person", "checker"), need="any"))
    assert answer(work, "checker", leave(work, start="2027-02-01", end="2027-02-01"))["status"] == "approved"


def test_changed_steps_do_not_touch_requests_on_their_way(work):
    r = leave(work)
    steps(work, "leave", step("ceo"))
    assert answer(work, "admin", r)["status"] == "approved"
    assert leave(work, start="2027-02-01", end="2027-02-01")["waiting_for"] == ["Ceo"]
    assert work("ceo", "DELETE", "/company/approval-steps/leave").json()["changed"] is False


def test_same_person_is_not_asked_twice(work):
    steps(work, "leave", step("manager"), step(("person", "admin")), step(("role", "hr")))
    assert answer(work, "admin", leave(work))["waiting_for"] == ["Hr"]


def test_reject_can_send_back(work):
    steps(work, "leave", step("manager", reject="back"))
    assert answer(work, "admin", leave(work), "reject", "Wrong dates")["status"] == "changes"


def test_condition_on_money(work):
    steps(work, "other", step("manager"), step("ceo", when={"fact": "amount", "least": 5000}))
    ask = lambda n: work("support", "POST", "/company/requests", {"kind": "other", "data": {"title": "New chair", "amount": n}}).json()  # noqa: E731
    assert answer(work, "admin", ask(4999))["status"] == "approved"
    assert answer(work, "admin", ask(5000))["waiting_for"] == ["Ceo"]


def test_steps_are_checked(work):
    steps(work, "leave", step(("person", "customer")), code=422)
    steps(work, "leave", step(("role", "nothing")), code=422)
    steps(work, "leave", step("manager", when={"fact": "amount", "least": 5}), code=422)
    steps(work, "leave", code=422)
    steps(work, "leave", step("ceo"), who="hr", code=403)
    got = work("ceo", "POST", "/company/approval-steps/leave/try", {"steps": [step("manager"), step("hr", when={"fact": "days", "least": 3})], "user_id": "support", "facts": {"days": 1}}).json()
    assert [(s["asked"], s["people"]) for s in got["steps"]] == [(True, ["Admin"]), (False, ["HR"])]


def test_late_answers_go_up(work, db):
    r = leave(work, start="2027-02-01", end="2027-02-01")
    work.set(MONDAY + timedelta(days=3), "10:00")
    assert waiting(work, "ceo") == [r["id"]] and waiting(work, "admin") == [r["id"]]
    assert "Late" in work.get("ceo", f"/company/requests/{r['id']}")["history"][-1]["action"]
    before = run(db.notifications.count_documents({}))
    waiting(work, "ceo")
    assert run(db.notifications.count_documents({})) == before, "told once"


def test_somebody_answers_while_i_am_away(work):
    r = leave(work)
    assert work("admin", "PUT", "/company/away", {"to": "support", "first": "2027-01-04", "last": "2027-01-05"}).status_code == 204
    assert waiting(work, "support") == [], "never their own request"
    assert work("admin", "PUT", "/company/away", {"to": "checker", "first": "2027-01-04", "last": "2027-01-05"}).status_code == 204
    assert waiting(work, "checker") == [r["id"]]
    assert answer(work, "checker", r)["history"][-1]["action"] == "Approved for Admin"
    other = leave(work, start="2027-02-01", end="2027-02-01")
    work.set(date(2027, 1, 6), "10:00")
    assert waiting(work, "checker") == [] and work.get("admin", "/company/away") is None
    answer(work, "checker", other, code=404)


def test_give_one_request_to_someone_else(work):
    r = leave(work)
    give = lambda who, to: work(who, "POST", f"/company/requests/{r['id']}/give", {"user_id": to}).status_code  # noqa: E731
    assert [give("admin", "support"), give("admin", "customer"), give("hr", "checker"), give("admin", "checker")] == [422, 422, 403, 204]
    assert waiting(work, "admin") == [] and answer(work, "checker", r)["status"] == "approved"


def test_when_somebody_leaves(work, db):
    theirs, asked = leave(work, "admin"), leave(work)
    assert work("ceo", "DELETE", "/admin/team/admin").status_code == 204
    assert run(db.work_requests.find_one({"id": theirs["id"]}))["status"] == "cancelled"
    assert waiting(work, "ceo") == [asked["id"]]


def test_comment_tells_the_other_side(work, db):
    r = leave(work)
    assert work("admin", "POST", f"/company/requests/{r['id']}/comment", {"text": "Who will cover for you?"}).status_code == 204
    assert run(db.notifications.count_documents({"user_id": "support", "kind": "message"})) == 1
    assert work("employee", "POST", f"/company/requests/{r['id']}/comment", {"text": "Hello"}).status_code == 404


# --- Attendance ---
def month(api, who="support", m="2027-01"):
    return api.get(who, f"/company/attendance?month={m}")


def test_check_in_and_out(work):
    go = lambda way: work("support", "POST", f"/company/attendance/{way}").status_code  # noqa: E731
    assert month(work)["today"]["state"] == "not_in" and go("out") == 409
    assert go("in") == 204 and go("in") == 409
    today = month(work)["today"]
    assert today["state"] == "working" and today["late_min"] == 30
    work.set(MONDAY, "13:00")
    assert go("out") == 204 and go("out") == 409
    work.set(MONDAY, "14:00")
    assert go("in") == 204
    work.set(MONDAY, "18:30")
    assert go("out") == 204
    m = month(work)
    assert m["today"]["minutes"] == 180 + 270 and m["today"]["state"] == "done" and (m["worked"], m["late"]) == (1, 1)


def test_a_few_minutes_are_not_late(work):
    work.set(MONDAY, "09:40")
    work("support", "POST", "/company/attendance/in")
    assert month(work)["today"]["late_min"] == 0


def test_every_kind_of_day(work):
    answer(work, "admin", leave(work, start="2027-01-06", end="2027-01-06"))
    work.set(date(2027, 1, 7), "10:00")
    states = {d["day"][-2:]: d["state"] for d in month(work)["days"]}
    assert states["01"] == "absent" and states["03"] == "off" and states["05"] == "absent" and states["06"] == "leave" and states["07"] == "not_in" and states["08"] == "none"
    assert month(work, m="2026-12")["absent"] == 0, "before attendance began"


def test_night_shift_and_forgotten_check_out(work):
    work.set(MONDAY, "20:00")
    work("support", "POST", "/company/attendance/in")
    work.set(date(2027, 1, 5), "05:00")
    assert work("support", "POST", "/company/attendance/out").status_code == 204 and month(work)["days"][3]["minutes"] == 540
    work("checker", "POST", "/company/attendance/in")
    work.set(date(2027, 1, 6), "09:00")
    assert work("checker", "POST", "/company/attendance/in").status_code == 204
    assert month(work, "checker")["days"][4]["state"] == "forgot"


def test_correction(work):
    work.set(date(2027, 1, 5), "10:00")
    ask = lambda **d: work("support", "POST", "/company/requests", {"kind": "correction", "data": {"day": "2027-01-04", "first": "09:30", "last": "18:30", "reason": "Forgot", **d}})  # noqa: E731
    assert [ask(day="2027-01-06").status_code, ask(last="09:00").status_code, ask(day="2027-01-05").status_code, ask(first="25:00").status_code] == [422] * 4
    r = ask().json()
    assert ask().status_code == 409
    answer(work, "admin", r)
    d = month(work)["days"][3]
    assert (d["state"], d["minutes"], d["corrected"]) == ("done", 540, True)
    assert ask(last="18:00").status_code == 201, "a day can be corrected again"


def test_team_sees_only_its_reach_and_no_reasons(work, db):
    leave(work)
    run(db.users.update_one({"user_id": "admin"}, {"$set": {"admin_role": "team_leader"}}))
    rows = work.get("admin", "/company/attendance/team?day=2027-01-04")
    assert {r["person"]["user_id"] for r in rows} == {"admin", "support"}
    away = work.get("admin", "/company/leave/team?month=2027-01")
    assert len(away) == 1 and set(away[0]) == {"person", "start", "end", "days", "status"}
    assert len(work.get("hr", "/company/attendance/team?day=2027-01-04")) == 7


def test_download(work):
    work("support", "POST", "/company/attendance/in")
    text = work("hr", "GET", "/company/attendance.csv?month=2027-01").text
    assert "Support,Support Executive,1,0.0,1" in text


def test_office_rules(work):
    body = {"start": "10:00", "end": "19:00", "grace_min": 5, "days_off": [5, 6, 6]}
    assert work("hr", "PUT", "/company/office", body).json()["days_off"] == [5, 6]
    assert work("hr", "PUT", "/company/office", {**body, "end": "09:00"}).status_code == 422
    assert work("hr", "POST", "/company/holidays", {"day": "2027-01-26", "name": "Republic Day"}).status_code == 201
    assert work("hr", "POST", "/company/holidays", {"day": "2027-01-26", "name": "Again"}).status_code == 409
    assert work("hr", "DELETE", "/company/holidays/2027-01-26").json()["holidays"] == []
    types = [{"id": "casual", "name": "Casual leave", "days": 10}, {"name": "Marriage leave", "days": 5}]
    got = work("hr", "PUT", "/company/leave/types", {"types": types}).json()["leave_types"]
    assert got[0]["id"] == "casual" and got[1]["id"].startswith("marriage-leave-") and left(work)["left"] == 10
