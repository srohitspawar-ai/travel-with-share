"""Tell me when a ride comes, and publishing with only a price per seat."""

from datetime import timedelta

import pytest

from models.rides import utcnow
from tests.company.conftest import run

PLACES = {"pune": ("Kharadi, Pune", 18.551, 73.941), "nashik": ("Nashik, Maharashtra", 19.997, 73.79), "near_nashik": ("Satpur, Nashik", 20.0, 73.72), "mumbai": ("Mumbai", 19.076, 72.877), "aurangabad": ("Aurangabad", 19.876, 75.343)}


def place(name):
    label, lat, lng = PLACES[name]
    return {"label": label, "place_type": "other", "point": {"lat": lat, "lng": lng}}


def wait(api, who, a="pune", b="nashik", code=201, **more):
    r = api(who, "POST", "/ride-alerts", {"pickup": place(a), "destination": place(b), **more})
    assert r.status_code == code, r.text
    return r.json()


@pytest.fixture
def publish(api, monkeypatch):
    async def straight(a, b):
        return {"distance_km": 170, "duration_min": 240, "geometry": [a, b], "source": "estimate"}

    monkeypatch.setattr("routers.rides.road_route", straight)

    def go(who, a="pune", b="nashik", code=201, **more):
        body = {"owner_name": who.title(), "participation": "own_car", "mode": "own_car", "pickup": place(a), "destination": place(b), "departure_at": (utcnow() + timedelta(hours=5)).isoformat(), "seats_total": 1, "seat_price": 300, **more}
        r = api(who, "POST", "/rides", body)
        assert r.status_code == code, r.text
        return r.json()

    return go


def told(db, who):
    return [n for n in run(db.notifications.find({"user_id": who, "title": "A ride for you"}).to_list(99))]


def test_told_once_with_day_and_price(api, db, publish):
    wait(api, "customer")
    ride = publish("employee")
    (n,) = told(db, "customer")
    assert n["body"].startswith("Kharadi → Nashik, ") and n["body"].endswith("₹300") and n["link"] == f"/ride/{ride['id']}"
    assert told(db, "employee") == []


@pytest.mark.parametrize("a,b,yes", [("pune", "near_nashik", True), ("nashik", "pune", False), ("pune", "mumbai", False), ("pune", "aurangabad", False)])
def test_only_rides_that_help(api, db, publish, a, b, yes):
    wait(api, "customer")
    publish("employee", a, b)
    assert len(told(db, "customer")) == int(yes)


@pytest.mark.parametrize("vehicle,ride,yes", [("bike", {"vehicle_type": "bike"}, True), ("bike", {}, False), ("car", {}, True), ("car", {"vehicle_type": "bike"}, False), ("cab", {}, False), ("cab", {"participation": "will_book", "mode": "undecided"}, True)])
def test_the_vehicle_they_asked_for(api, db, publish, vehicle, ride, yes):
    wait(api, "customer", vehicle=vehicle)
    publish("employee", **ride)
    assert len(told(db, "customer")) == int(yes)


def test_not_told(api, db, publish):
    for who in ("customer", "support", "hr", "checker"):
        wait(api, who)
    run(db.blocks.insert_one({"user_id": "employee", "blocked_id": "customer"}))
    run(db.ride_alerts.update_one({"user_id": "support"}, {"$set": {"expires_at": utcnow() - timedelta(minutes=1)}}))
    for who in ("employee", "hr"):
        run(db.profiles.insert_one({"user_id": who, "gender": "female"}))
    publish("employee", women_only=True)
    assert [len(told(db, w)) for w in ("customer", "support", "hr", "checker")] == [0, 0, 1, 0], "blocked, over, a woman, not a woman"


def test_a_ride_after_landing_is_told_when_it_goes_live(api, db, publish, monkeypatch):
    wait(api, "customer")
    later = utcnow() + timedelta(hours=1)
    publish("employee", arrival={"kind": "flight", "number": "6E 1", "arrival_at": later.isoformat(), "source": "manual"})
    assert told(db, "customer") == []
    run(db.rides.update_many({}, {"$set": {"visible_from": utcnow() - timedelta(minutes=1)}}))
    monkeypatch.setattr("lib.notify._last_check", 0.0)
    api.get("support", "/rides/open")
    assert len(told(db, "customer")) == 1


def test_my_routes(api, db):
    first = wait(api, "customer")
    assert wait(api, "customer", vehicle="car")["id"] == first["id"], "the same route is kept once"
    wait(api, "customer", "pune", "pune", code=422)
    assert [r["vehicle"] for r in api.get("customer", "/ride-alerts")] == ["car"] and api.get("support", "/ride-alerts") == []
    api("support", "DELETE", f"/ride-alerts/{first['id']}")
    assert len(api.get("customer", "/ride-alerts")) == 1, "nobody else can stop it"
    assert api("customer", "DELETE", f"/ride-alerts/{first['id']}").status_code == 204 and api.get("customer", "/ride-alerts") == []


def test_at_most_ten_and_gone_with_the_account(api, db):
    wait(api, "customer")
    doc = run(db.ride_alerts.find_one({}, {"_id": 0}))
    run(db.ride_alerts.insert_many([{**doc, "id": str(i)} for i in range(9)]))
    wait(api, "customer", "pune", "mumbai", code=409)
    assert api("customer", "POST", "/me/delete-account").status_code == 200
    assert run(db.ride_alerts.count_documents({})) == 0


@pytest.mark.parametrize("ride", [{}, {"participation": "booked", "mode": "uber"}, {"participation": "will_book", "mode": "undecided"}])
def test_a_price_per_seat_is_enough(api, publish, ride):
    made = publish("employee", **ride)
    assert (made["seat_price"], made["booked_fare"], made["estimated_fare"], made["fuel_cost_per_km"]) == (300, None, None, None)
    (hit,) = api.get("customer", "/rides/search?from_lat=18.551&from_lng=73.941&to_lat=19.997&to_lng=73.79")
    assert hit["share_cost_per_seat"] == 300 and hit["cost_basis"] == "seat"


def test_without_any_price_it_is_refused(publish):
    publish("employee", seat_price=None, code=422)
    publish("employee", seat_price=None, participation="booked", mode="uber", code=422)
