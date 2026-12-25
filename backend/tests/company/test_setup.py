"""Migrations, the first CEO, and sample data."""

import types

import pytest

import company.bootstrap as bootstrap
import migrations
from company.demo import clear_demo, seed_demo
from tests.company.conftest import run


def test_migrations_run_once_and_in_order(api, db):
    before = run(db.departments.count_documents({}))
    assert run(migrations.run_migrations()) == [] and run(db.departments.count_documents({})) == before
    assert [m["_id"] for m in run(db.migrations.find({"status": "done"}).to_list(99))] == migrations.names()


def test_a_failed_migration_stops_the_rest_and_can_run_again(db, monkeypatch):
    done, broken = [], [True]

    async def bad(_db):
        if broken[0]:
            raise RuntimeError("no")
        done.append("a")

    async def good(_db):
        done.append("b")

    monkeypatch.setattr(migrations, "names", lambda: ["m0001", "m0002"])
    monkeypatch.setattr(migrations.importlib, "import_module", lambda n: types.SimpleNamespace(up=bad if n.endswith("1") else good))
    assert run(migrations.run_migrations()) == [] and done == []
    broken[0] = False
    assert run(migrations.run_migrations()) == ["m0001", "m0002"] and done == ["a", "b"]


@pytest.fixture
def newcomer(api, db, monkeypatch):
    run(db.users.delete_many({}))
    run(db.users.insert_many([{"user_id": "me", "clerk_id": "ck", "email": "boss@x.com"}, {"user_id": "other", "clerk_id": "c2", "email": "other@x.com"}]))
    monkeypatch.setenv("CEO_EMAIL", "Boss@x.com")
    monkeypatch.setattr(bootstrap, "clerk_email_is_verified", lambda _id, _email: True)
    return api


def test_first_ceo_from_the_server_setting(newcomer, db):
    assert newcomer.get("other", "/admin/me")["role"] is None
    assert newcomer.get("me", "/admin/me")["role"] == "owner"
    run(db.users.update_one({"user_id": "me"}, {"$set": {"email": "old@x.com"}}))
    run(db.users.update_one({"user_id": "other"}, {"$set": {"email": "boss@x.com"}}))
    assert newcomer.get("other", "/admin/me")["role"] is None, "only while there is no CEO"


def test_an_unconfirmed_email_never_becomes_ceo(newcomer, monkeypatch):
    monkeypatch.setattr(bootstrap, "clerk_email_is_verified", lambda _id, _email: False)
    assert newcomer.get("me", "/admin/me")["role"] is None


def test_make_ceo_needs_an_existing_account(newcomer):
    with pytest.raises(LookupError):
        run(bootstrap.make_ceo("nobody@x.com"))
    assert run(bootstrap.make_ceo("OTHER@x.com ")) == "other" and newcomer.get("other", "/admin/me")["role"] == "owner"


def test_sample_data_only_in_development(db, monkeypatch):
    monkeypatch.delenv("APP_ENV", raising=False)
    with pytest.raises(PermissionError):
        run(seed_demo())
    monkeypatch.setenv("APP_ENV", "development")
    run(migrations.run_migrations())
    run(seed_demo())
    run(seed_demo())
    assert run(db.employees.count_documents({"demo": True})) == run(db.users.count_documents({"demo": True})) == 9
    run(clear_demo())
    assert run(db.users.count_documents({})) == 0
    run(db.users.insert_one({"user_id": "real", "is_admin": True}))
    with pytest.raises(PermissionError):
        run(seed_demo())


def test_true_saved_as_text_makes_the_ceo(newcomer, db, monkeypatch):
    monkeypatch.delenv("CEO_EMAIL")
    run(db.users.update_one({"user_id": "me"}, {"$set": {"is_admin": "true"}}))
    run(db.users.update_one({"user_id": "other"}, {"$set": {"is_admin": "false"}}))
    run(db.migrations.delete_one({"_id": "m0002_ceo_value"}))
    assert run(migrations.run_migrations()) == ["m0002_ceo_value"]
    assert newcomer.get("me", "/admin/me")["role"] == "owner"
    assert newcomer.get("other", "/admin/me")["role"] is None
    assert run(db.employees.count_documents({"user_id": "me"})) == 1


def test_true_saved_as_text_works_when_the_page_is_opened(newcomer, db, monkeypatch):
    monkeypatch.delenv("CEO_EMAIL")
    run(db.users.update_one({"user_id": "me"}, {"$set": {"is_admin": "true"}}))
    run(db.users.update_one({"user_id": "other"}, {"$set": {"is_admin": "false"}}))
    assert newcomer.get("other", "/admin/me")["role"] is None
    assert newcomer.get("me", "/admin/me")["role"] == "owner"
    assert run(db.users.find_one({"user_id": "me"}))["is_admin"] is True


def test_the_founder_becomes_ceo_once_and_only_with_a_confirmed_email(newcomer, db, monkeypatch):
    monkeypatch.delenv("CEO_EMAIL")
    monkeypatch.setattr(bootstrap, "FOUNDER", bootstrap.hashlib.sha256(b"boss@x.com").hexdigest())
    monkeypatch.setattr(bootstrap, "clerk_email_is_verified", lambda _id, _email: False)
    assert newcomer.get("me", "/admin/me")["role"] is None
    monkeypatch.setattr(bootstrap, "clerk_email_is_verified", lambda _id, _email: True)
    assert newcomer.get("other", "/admin/me")["role"] is None
    run(db.users.update_one({"user_id": "other"}, {"$set": {"is_admin": True}}))
    assert newcomer.get("me", "/admin/me")["role"] is None, "only while there is no CEO"
    run(db.users.update_one({"user_id": "other"}, {"$unset": {"is_admin": ""}}))
    assert newcomer.get("me", "/admin/me")["role"] == "owner"
