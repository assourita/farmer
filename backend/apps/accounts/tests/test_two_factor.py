"""Double authentification par code SMS / WhatsApp."""

import re

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.notifications.backends import console_outbox
from apps.notifications.models import OutboundMessage

pytestmark = pytest.mark.django_db
GOOD = "Baobab-du-fleuve-42"


@pytest.fixture
def user():
    u = User.objects.create_user("awa", "awa@example.org", GOOD, phone="76 12 34 56")
    return u


def last_code():
    return re.search(r"\b(\d{6})\b", console_outbox[-1]["message"]).group(1)


def login(username=None, password=GOOD):
    return APIClient().post(
        "/api/auth/login/", {"username": username or "awa", "password": password}
    )


def authed(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def test_login_without_2fa_returns_tokens(user):
    res = login()
    assert res.status_code == 200
    assert "access" in res.data


def test_enable_then_login_requires_code(user):
    client = authed(user)
    res = client.post("/api/auth/2fa/setup/", {"channel": "SMS"})
    assert res.status_code == 200, res.data
    assert res.data["phone_hint"].endswith("56")
    # Mauvais code d'abord
    bad = client.post("/api/auth/2fa/confirm/", {"challenge": res.data["challenge"], "code": "000000" if last_code() != "000000" else "111111"})
    assert bad.status_code == 400
    ok = client.post("/api/auth/2fa/confirm/", {"challenge": res.data["challenge"], "code": last_code()})
    assert ok.status_code == 200
    assert ok.data["two_factor_enabled"] is True

    res = login()
    assert res.status_code == 200
    assert res.data["two_factor_required"] is True
    assert "access" not in res.data
    # Le code n'est pas conservé dans la trace des messages.
    assert OutboundMessage.objects.filter(kind="otp").exclude(body="").count() == 0
    msg = console_outbox[-1]
    assert msg["to"] == "22376123456" and msg["channel"] == "SMS"

    verify = APIClient().post(
        "/api/auth/login/verify/", {"challenge": res.data["challenge"], "code": last_code()}
    )
    assert verify.status_code == 200
    assert "access" in verify.data
    # Un code ne sert qu'une fois.
    again = APIClient().post(
        "/api/auth/login/verify/", {"challenge": res.data["challenge"], "code": last_code()}
    )
    assert again.status_code == 400


def test_wrong_password_never_sends_code(user):
    user.two_factor_enabled = True
    user.save()
    before = len(console_outbox)
    res = login(password="mauvais")
    assert res.status_code == 401
    assert len(console_outbox) == before


def test_too_many_wrong_codes_burn_challenge(user):
    user.two_factor_enabled = True
    user.save()
    res = login()
    good = last_code()
    wrong = "123456" if good != "123456" else "654321"
    for _ in range(5):
        r = APIClient().post("/api/auth/login/verify/", {"challenge": res.data["challenge"], "code": wrong})
        assert r.status_code == 400
    r = APIClient().post("/api/auth/login/verify/", {"challenge": res.data["challenge"], "code": good})
    assert r.status_code == 400


def test_challenge_cannot_be_used_for_setup(user):
    user.two_factor_enabled = True
    user.save()
    res = login()
    r = authed(user).post("/api/auth/2fa/confirm/", {"challenge": res.data["challenge"], "code": last_code()})
    assert r.status_code == 400


def test_disable_needs_password(user):
    user.two_factor_enabled = True
    user.save()
    client = authed(user)
    assert client.post("/api/auth/2fa/disable/", {"password": "faux"}).status_code == 400
    r = client.post("/api/auth/2fa/disable/", {"password": GOOD})
    assert r.status_code == 200 and r.data["two_factor_enabled"] is False


def test_owner_is_invited_to_enable(user):
    from apps.farms.demo_seed import seed_demo_platform

    demo = seed_demo_platform()
    owner = demo["users"]["OWNER"]
    res = authed(owner).get("/api/auth/me/")
    assert res.data["two_factor_suggested"] is True
    assert authed(user).get("/api/auth/me/").data["two_factor_suggested"] is False
