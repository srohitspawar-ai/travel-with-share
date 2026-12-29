"""Alerts of the phone app stop when that person signs out, and nobody can stop somebody else's."""

from tests.company.conftest import run

TOKEN = {"platform": "android", "expo_token": "ExponentPushToken[abc]"}


def test_signing_out_stops_alerts_on_that_phone(api, db):
    off = lambda: run(db.push_tokens.find_one({"token": TOKEN["expo_token"]}))["disabled"]  # noqa: E731
    assert api("customer", "POST", "/register-push", TOKEN).status_code == 201 and off() is False
    assert api("support", "POST", "/unregister-push", TOKEN).status_code == 204 and off() is False
    assert api("customer", "POST", "/unregister-push", TOKEN).status_code == 204 and off() is True
    api("support", "POST", "/register-push", TOKEN)
    assert run(db.push_tokens.count_documents({})) == 1 and off() is False, "the next person on the same phone"
