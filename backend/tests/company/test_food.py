"""Veg labels, the place list and the stars people give."""

import json
from pathlib import Path

import pytest

from lib import roadhelp
from lib.food import veg_label
from lib.roadhelp import parse
from tests.company.conftest import run

CASES = json.loads((Path(__file__).parents[3] / "frontend/src/lib/food_labels.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda c: str(c["tags"].get("name")))
def test_veg_labels(case):
    assert veg_label(case["tags"]) == case["veg"]


def test_food_places_have_one_steady_number():
    def at(kind, number, lat):
        return {"type": kind, "id": number, "lat": lat, "lon": 73.85, "tags": {"name": "Sagar", "cuisine": "south_indian"}}

    twice = [at("way", 9, 18.5201), at("node", 5, 18.5202)]
    for lat in (18.52, 18.53):
        found = parse("food", lat, 73.85, twice)
        assert [(p["id"], p["foods"]) for p in found] == [("node/5", "south indian sagar")]
    assert "id" not in parse("petrol", 18.52, 73.85, twice)[0]
    backup = parse("food", 18.52, 73.85, [{"lat": 18.52, "lon": 73.85, "tags": {"name": "A", "osm_type": "n", "osm_id": 7}}])
    assert backup[0]["id"] == "node/7"


def give(api, who, stars=5, place="node/5", code=200):
    r = api(who, "PUT", "/food/stars", {"place_id": place, "name": "Hotel Sagar", "stars": stars})
    assert r.status_code == code, r.text
    return r.json()


def test_one_person_counts_once(api):
    assert give(api, "customer", 2) == {"average": 2, "people": 1, "mine": 2}
    assert give(api, "customer", 4) == {"average": 4, "people": 1, "mine": 4}
    assert give(api, "support", 5) == {"average": 4.5, "people": 2, "mine": 5}
    found = api("customer", "POST", "/food/stars/find", {"ids": ["node/5", "way/1"]}).json()
    assert found == {"node/5": {"average": 4.5, "people": 2, "mine": 4}}


def test_wrong_stars_are_refused(api):
    give(api, "customer", 6, code=422)
    give(api, "customer", 0, code=422)
    give(api, "customer", place="node/x", code=422)


def test_too_many_in_one_day(api):
    for n in range(20):
        give(api, "customer", place=f"node/{n}")
    give(api, "customer", place="node/99", code=429)
    give(api, "customer", 1, place="node/3")


def test_the_team_removes_fake_stars(api):
    give(api, "customer", 1)
    row = api.get("support", "/admin/stars")[0]
    assert (row["place"], row["stars"], row["person"]) == ("Hotel Sagar", 1, "Customer")
    assert api("support", "DELETE", f"/admin/stars/{row['id']}").status_code == 204
    assert api("support", "DELETE", f"/admin/stars/{row['id']}").status_code == 404
    assert api.get("support", "/admin/stars") == []
    assert any("Removed a 1-star rating" in e["action"] for e in api.get("ceo", "/admin/log"))


def test_stars_go_with_the_account(api, db, monkeypatch):
    monkeypatch.setattr("routers.account.clerk_delete_user", lambda _id: True)
    give(api, "customer")
    assert api("customer", "POST", "/me/delete-account").status_code == 200
    assert run(db.food_stars.count_documents({})) == 0


def test_the_typed_distance_is_the_distance_searched(monkeypatch):
    asked = []

    class Reply:
        status_code = 200

        def __init__(self, n):
            self.n = n

        def json(self):
            return {"elements": [{"type": "node", "id": i, "lat": 18.52 + i / 5000, "lon": 73.85, "tags": {"name": f"Hotel {i}"}} for i in range(self.n)]}

    async def post(_url, data):
        asked.append(data["data"].split("around:")[1].split(",")[0])
        return Reply(30)

    monkeypatch.setattr(roadhelp._client, "post", post)
    monkeypatch.setattr(roadhelp, "_cache", {})
    assert len(run(roadhelp.help_places("hotel", 18.52, 73.85, 8))) == 30 and asked == ["8000"]
    run(roadhelp.help_places("hotel", 18.52, 73.85, 8))
    assert len(asked) == 1, "kept"
    run(roadhelp.help_places("hotel", 18.52, 73.85, 25))
    assert asked[1:] == ["5000", "25000"], "close by first"
    assert len(run(roadhelp.help_places("hotel", 18.52, 73.85))) == 20 and asked[3:] == ["5000"], "older pages work as before"


def test_distance_limits(api):
    for km in (0, 51, "x"):
        assert api("customer", "GET", f"/geo/help?kind=hotel&lat=18.5&lng=73.8&km={km}").status_code == 422
