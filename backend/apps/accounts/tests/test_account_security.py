"""Connexion, mots de passe et comptes démo."""

import re

import pytest
from django.core import mail
from rest_framework.test import APIClient

from apps.accounts.bootstrap import ensure_platform_admin, lock_demo_accounts
from apps.accounts.models import User
from apps.accounts.security import MAX_FAILURES_ACCOUNT_IP
from apps.farms.demo_seed import DEMO_PASSWORD, seed_demo_platform
from apps.farms.models import Farm, FarmMembership
from apps.permissions.models import Role
from apps.permissions.services import provision_farm_roles
from apps.permissions.tests.legacy import provision_all_roles

pytestmark = pytest.mark.django_db
GOOD = "Baobab-du-fleuve-42"
OTHER = "Pirogue-rouge-du-soir-7"


@pytest.fixture
def user():
    return User.objects.create_user("awa", "awa@example.org", GOOD)


@pytest.fixture
def demo():
    return seed_demo_platform()


def login(username, password, **extra):
    return APIClient().post(
        "/api/auth/login/", {"username": username, "password": password}, **extra
    )


def bearer(token):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


def as_member(demo, code):
    client = APIClient()
    client.force_authenticate(demo["users"][code])
    client.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return client


def reset_member(demo, actor, target):
    membership = FarmMembership.objects.get(
        farm=demo["farm"], user=demo["users"][target]
    )
    return as_member(demo, actor).post(
        f"/api/farms/members/{membership.id}/reset-password/"
    )


# --- Tentatives de connexion ---------------------------------------------


def test_repeated_failures_block_even_the_right_password(user):
    for _ in range(MAX_FAILURES_ACCOUNT_IP):
        assert login("awa", "faux").status_code == 401
    blocked = login("awa", GOOD)
    assert blocked.status_code == 429
    assert int(blocked["Retry-After"]) > 0


def test_block_does_not_lock_the_owner_out_from_another_address(user):
    for _ in range(MAX_FAILURES_ACCOUNT_IP):
        login("awa", "faux", REMOTE_ADDR="10.0.0.1")
    assert login("awa", GOOD, REMOTE_ADDR="10.0.0.2").status_code == 200


def test_forged_forwarded_header_does_not_bypass_the_block(user):
    for i in range(MAX_FAILURES_ACCOUNT_IP):
        login("awa", "faux", HTTP_X_FORWARDED_FOR=f"1.2.3.{i}")
    assert login("awa", GOOD, HTTP_X_FORWARDED_FOR="9.9.9.9").status_code == 429


def test_success_resets_the_counter(user):
    for _ in range(MAX_FAILURES_ACCOUNT_IP - 1):
        login("awa", "faux")
    assert login("awa", GOOD).status_code == 200
    assert login("awa", "faux").status_code == 401
    assert login("awa", GOOD).status_code == 200


# --- Mot de passe oublié --------------------------------------------------


def forgot(identifier):
    return APIClient().post("/api/auth/password/forgot/", {"identifier": identifier})


def link_parts():
    return re.search(r"#uid=([^&\s]+)&token=(\S+)", mail.outbox[-1].body).groups()


def reset(uid, token, password):
    return APIClient().post(
        "/api/auth/password/reset/",
        {"uid": uid, "token": token, "password": password},
    )


def test_forgot_answers_the_same_for_unknown_accounts(user, settings):
    settings.PASSWORD_RESET_BY_EMAIL = True
    known, unknown = forgot("awa@example.org"), forgot("personne")
    assert (known.status_code, known.data) == (unknown.status_code, unknown.data)
    assert len(mail.outbox) == 1


def test_reset_link_works_once_and_closes_sessions(user, settings):
    settings.PASSWORD_RESET_BY_EMAIL = True
    old = login("awa", GOOD).data
    forgot("awa")
    uid, token = link_parts()
    assert reset(uid, token, "12345678").status_code == 400  # trop simple
    assert reset(uid, token, OTHER).status_code == 200
    assert reset(uid, token, GOOD).status_code == 400
    assert login("awa", OTHER).status_code == 200
    assert bearer(old["access"]).get("/api/auth/me/").status_code == 401


def test_without_mail_server_nothing_is_promised(user, settings):
    settings.PASSWORD_RESET_BY_EMAIL = False
    assert forgot("awa").data == {"email_enabled": False}
    assert not mail.outbox


def test_invalid_link_is_refused(user):
    assert reset("x", "y", OTHER).status_code == 400


# --- Changement de mot de passe ------------------------------------------


def test_change_password_returns_a_working_session(user):
    User.objects.update(must_change_password=True)
    client = bearer(login("awa", GOOD).data["access"])
    url = "/api/auth/password/change/"
    wrong = client.post(url, {"current_password": "faux", "password": OTHER})
    assert wrong.status_code == 400
    done = client.post(url, {"current_password": GOOD, "password": OTHER})
    assert done.status_code == 200
    me = bearer(done.data["access"]).get("/api/auth/me/")
    assert me.status_code == 200 and me.data["must_change_password"] is False


# --- Réinitialisation par un responsable ---------------------------------


def test_owner_gives_a_temporary_password(demo):
    done = reset_member(demo, Role.SystemCode.OWNER, Role.SystemCode.FARM_MANAGER)
    assert done.status_code == 200
    session = login("gerant.ferme", done.data["temporary_password"])
    assert session.status_code == 200
    assert session.data["must_change_password"] is True
    me = bearer(session.data["access"]).get("/api/auth/me/")
    assert me.data["must_change_password"] is True


def test_manager_cannot_take_over_the_owner(demo):
    refused = reset_member(demo, Role.SystemCode.FARM_MANAGER, Role.SystemCode.OWNER)
    assert refused.status_code == 403
    assert login("prop.ferme", DEMO_PASSWORD).status_code == 200


def test_account_shared_with_another_farm_cannot_be_reset(demo):
    other = Farm.objects.create(name="Autre", slug="autre")
    manager = demo["users"][Role.SystemCode.FARM_MANAGER]
    roles = provision_farm_roles(other)
    FarmMembership.objects.create(
        farm=other, user=manager, role=roles[Role.SystemCode.OWNER]
    )
    refused = reset_member(demo, Role.SystemCode.OWNER, Role.SystemCode.FARM_MANAGER)
    assert refused.status_code == 403
    assert login("gerant.ferme", DEMO_PASSWORD).status_code == 200


# --- Anciens rôles --------------------------------------------------------


def test_retired_account_is_told_why_and_nothing_is_deleted(demo, user):
    vet = provision_all_roles(demo["farm"])["VET"]
    membership = FarmMembership.objects.create(farm=demo["farm"], user=user, role=vet)
    refused = login("awa", GOOD)
    assert refused.status_code == 403
    assert "propriétaire" in refused.data["detail"]
    assert "access" not in refused.data
    # Sans le bon mot de passe, on n'apprend rien sur le compte.
    assert login("awa", "faux").status_code == 401
    membership.refresh_from_db()
    assert membership.is_active and membership.role_id == vet.id


# --- Comptes démo et administrateur --------------------------------------


def test_published_demo_accounts_are_locked_but_changed_ones_kept(demo):
    manager = demo["users"][Role.SystemCode.FARM_MANAGER]
    manager.set_password(GOOD)
    manager.save()
    User.objects.create_user("vet.ferme", "vet@ferme.local", DEMO_PASSWORD)
    # platform.admin, prop.ferme, coursier.ferme et l'ancien compte de démo vet.ferme.
    assert lock_demo_accounts() == 4
    assert login("platform.admin", DEMO_PASSWORD).status_code == 401
    assert login("prop.ferme", DEMO_PASSWORD).status_code == 401
    assert login("gerant.ferme", GOOD).status_code == 200


def test_platform_admin_is_locked_even_when_demo_farm_stays(demo):
    assert lock_demo_accounts(keep_farm_accounts=True) == 1
    assert login("platform.admin", DEMO_PASSWORD).status_code == 401
    assert login("prop.ferme", DEMO_PASSWORD).status_code == 200


def test_platform_admin_from_environment(monkeypatch):
    assert ensure_platform_admin() == "absent"
    monkeypatch.setenv("PLATFORM_ADMIN_USERNAME", "direction")
    monkeypatch.setenv("PLATFORM_ADMIN_PASSWORD", "12345678")
    assert ensure_platform_admin().startswith("refusé")
    monkeypatch.setenv("PLATFORM_ADMIN_PASSWORD", GOOD)
    assert ensure_platform_admin() == "créé"
    monkeypatch.setenv("PLATFORM_ADMIN_PASSWORD", OTHER)
    assert ensure_platform_admin() == "existant"
    assert login("direction", GOOD).status_code == 200


def test_ready_page_gives_no_internal_detail(client):
    assert set(client.get("/readyz/").json()) == {"ok", "db", "commit"}
