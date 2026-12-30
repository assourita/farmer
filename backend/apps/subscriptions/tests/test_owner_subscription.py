"""Le propriétaire gère son abonnement ; la plateforme confirme et administre les fermes."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.subscriptions.models import Subscription, SubscriptionPlan
from apps.subscriptions.services import (
    create_subscription_for_farm,
    ensure_default_plans,
    grant_lifetime_license,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def ctx():
    demo = seed_demo_platform()
    plans = ensure_default_plans()

    # Chaque essai part d'une ferme sans abonnement.
    Subscription.objects.filter(farm=demo["farm"]).delete()

    def client(user):
        c = APIClient()
        c.force_authenticate(user)
        c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
        return c

    return {
        "farm": demo["farm"],
        "plans": plans,
        "owner": client(demo["users"]["OWNER"]),
        "manager": client(demo["users"]["FARM_MANAGER"]),
        "admin": client(demo["platform_admin"]),
    }


def renew(ctx, **extra):
    return ctx["owner"].post(
        "/api/saas/mine/",
        {"plan": str(ctx["plans"]["yearly"].id), "periods": 1,
         "method": "MOBILE_MONEY", "reference": "OM-778", **extra},
        format="json",
    )


def test_owner_asks_and_platform_confirms(ctx):
    create_subscription_for_farm(farm=ctx["farm"], plan=ctx["plans"]["monthly"], duration_days=10)
    asked = renew(ctx)
    assert asked.status_code == 201, asked.data
    assert asked.data["amount_xof"] == "150000" and asked.data["status"] == "PENDING"
    assert renew(ctx).status_code == 400  # une demande à la fois

    url = f"/api/saas/admin/payments/{asked.data['id']}/confirm/"
    assert ctx["owner"].post(url).status_code == 403
    assert ctx["admin"].post(url).status_code == 200
    assert ctx["admin"].post(url).status_code == 400

    mine = ctx["owner"].get("/api/saas/mine/").data
    assert mine["has_access"] and mine["subscription"]["plan"]["code"] == "yearly"
    live = Subscription.objects.get(farm=ctx["farm"], status="ACTIVE")
    # Les jours déjà payés ne sont pas perdus : 365 + environ 10.
    assert 373 <= (live.ends_at - timezone.now()).days <= 375


def test_renewal_reopens_a_suspended_farm(ctx):
    sub = create_subscription_for_farm(farm=ctx["farm"], plan=ctx["plans"]["monthly"])
    Subscription.objects.filter(pk=sub.pk).update(
        ends_at=timezone.now() - timedelta(days=40),
        grace_ends_at=timezone.now() - timedelta(days=30),
    )
    mine = ctx["owner"].get("/api/saas/mine/").data
    assert mine["has_access"] is False and mine["farm_status"] == "SUSPENDED"
    payment = renew(ctx).data
    ctx["admin"].post(f"/api/saas/admin/payments/{payment['id']}/confirm/")
    assert ctx["owner"].get("/api/saas/mine/").data["farm_status"] == "ACTIVE"


def test_lifetime_and_reference_rules(ctx):
    assert renew(ctx, reference="").status_code == 400
    assert ctx["manager"].get("/api/saas/mine/").status_code == 403
    grant_lifetime_license(farm=ctx["farm"])
    assert ctx["owner"].get("/api/saas/mine/").data["lifetime"] is True
    assert renew(ctx).status_code == 400


def test_only_monthly_and_yearly_are_offered(ctx):
    plans = ctx["owner"].get("/api/saas/mine/").data["plans"]
    assert [(p["name"], str(p["price_xof"])) for p in plans] == [
        ("Mensuel", "15000"), ("Annuel", "150000")
    ]


def test_a_price_set_by_the_platform_is_kept(ctx):
    SubscriptionPlan.objects.filter(code="monthly").update(price_xof=12000)
    ctx["admin"].post("/api/saas/admin/plans/seed/")
    assert SubscriptionPlan.objects.get(code="monthly").price_xof == 12000


def test_platform_admin_manages_farm_settings_and_accounts(ctx):
    url = f"/api/saas/admin/farms/{ctx['farm'].id}/"
    assert ctx["owner"].get(url).status_code == 403
    sheet = ctx["admin"].get(url).data
    assert {m["username"] for m in sheet["members"]} == {
        "prop.ferme", "gerant.ferme", "coursier.ferme"
    }
    res = ctx["admin"].patch(
        url, {"profile": {"phone": "+22376000000", "status": "ARCHIVED"},
              "settings": {"eggs_per_tray": 36}}, format="json"
    )
    assert res.status_code == 200
    assert res.data["profile"]["phone"] == "+22376000000"
    assert res.data["settings"]["eggs_per_tray"] == 36
    assert res.data["status"] == "ACTIVE"  # le statut a son propre bouton
    owner = next(m for m in sheet["members"] if m["username"] == "prop.ferme")
    reset = ctx["admin"].post(f"{url}members/{owner['id']}/reset-password/")
    user = get_user_model().objects.get(username="prop.ferme")
    assert user.check_password(reset.data["temporary_password"])


def test_owner_edits_farm_settings_and_manager_cannot(ctx):
    res = ctx["owner"].patch(
        "/api/farms/settings/",
        {"eggs_per_tray": 30, "profile": {"name": "Ferme Diallo & Fils"}}, format="json",
    )
    assert res.status_code == 200
    ctx["farm"].refresh_from_db()
    assert ctx["farm"].name == "Ferme Diallo & Fils"
    assert ctx["manager"].patch("/api/farms/settings/", {}, format="json").status_code == 403
