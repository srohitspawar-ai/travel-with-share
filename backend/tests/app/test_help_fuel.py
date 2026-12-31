"""The same rules as frontend/src/lib/roadHelp.fuel.test.ts."""

import pytest

from lib import roadhelp
from lib.roadhelp import parse


PUMPS = [
    {"name": "Indian Oil", "fuel:diesel": "yes", "fuel:cng": "yes"},
    {"name": "MNGL CNG Station"},
    {"brand": "HP"},
    {"operator": "Mahanagar Gas", "fuel:cng": "yes"},
    {"name": "Shree petrol and CNG pump"},
    {"name": "Old CNG", "fuel:cng": "no", "fuel:diesel": "yes"},
    {},
]


def at(tags, i=0):
    return {"lat": 18.5 + i / 100, "lon": 73.8, "tags": tags}


def names(kind, places):
    return [p["name"] for p in parse(kind, 18.5, 73.8, [at(t, i) for i, t in enumerate(places)])]


def test_petrol_and_cng_are_told_apart():
    assert names("cng", PUMPS) == ["Indian Oil", "MNGL CNG Station", "CNG pump", "Shree petrol and CNG pump"]
    assert names("petrol", PUMPS) == ["Indian Oil", "HP", "Shree petrol and CNG pump", "Old CNG", "Petrol pump"]


@pytest.mark.parametrize("tags,plugs", [
    ({"socket:type2_combo": "2", "socket:type2": "1", "motorcar": "yes"}, "CCS2, Type 2. For cars"),
    ({"socket:type2": "1", "socket:type2_cable": "1", "motorcar": "yes", "motorcycle": "yes"}, "Type 2. For cars and bikes"),
    ({"socket:chademo": "no", "scooter": "yes"}, "For bikes"),
    ({}, ""),
])
def test_plugs_say_only_what_the_map_knows(tags, plugs):
    assert parse("electric", 18.5, 73.8, [at(tags)])[0]["plugs"] == plugs


def test_chargers_have_a_company_and_are_open_to_all():
    assert names("electric", [{"operator": "Tata Power"}, {"access": "private", "name": "Office"}, {"network": "Statiq"}, {}]) == ["Tata Power", "Statiq", "Electric charger"]


@pytest.mark.parametrize("kind", ["cng", "electric"])
def test_the_page_can_ask_for_them(api, monkeypatch, kind):
    async def osm(k, lat, lng, km, most):
        return parse(k, lat, lng, [at({"fuel:cng": "yes", "socket:type2": "1"})], most)

    roadhelp._cache.clear()
    monkeypatch.setattr(roadhelp, "_osm", osm)
    (p,) = api.get("customer", f"/geo/help?kind={kind}&lat=18.5&lng=73.8&km=5")
    assert p["plugs"] == ("Type 2" if kind == "electric" else "")
