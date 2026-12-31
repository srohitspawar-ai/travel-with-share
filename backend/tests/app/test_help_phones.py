"""The same rules as frontend/src/lib/roadHelp.phones.test.ts."""

from lib.roadhelp import parse


def numbers(kind, places):
    return [p["phone"] for p in parse(kind, 15.49, 73.82, [{"lat": 15.49 + i / 1000, "lon": 73.82, "tags": t} for i, t in enumerate(places)])]


def test_one_number_is_never_shown_for_different_hotels():
    assert numbers("hotel", [
        {"name": "A", "phone": "+91 832 1111111"},
        {"name": "B", "phone": "0832 1111111"},
        {"name": "C", "phone": "+91 832 1111111; +91 832 2222222"},
        {"name": "D", "phone": "+91 832 3333333"},
        {"name": "E"},
    ]) == [None, None, "+918322222222", "+918323333333", None]


def test_a_hotel_on_the_map_twice_keeps_its_number():
    assert numbers("hotel", [{"name": "A", "phone": "+91 832 1111111"}, {"name": "a", "phone": "+91 832 1111111"}]) == ["+918321111111"]


def test_hospitals_may_share_a_number():
    assert numbers("hospital", [{"name": "A", "phone": "+91 832 1111111"}, {"name": "B", "phone": "+91 832 1111111"}]) == ["+918321111111"] * 2
