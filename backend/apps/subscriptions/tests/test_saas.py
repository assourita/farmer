from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.subscriptions.models import License, Subscription, SubscriptionPlan
from apps.subscriptions.services import (
    bootstrap_family_farm,
    create_subscription_for_farm,
    ensure_default_plans,
    farm_has_saas_access,
    grant_lifetime_license,
    refresh_subscription_status,
    suspend_subscription,
)

User = get_user_model()


@pytest.mark.django_db
def test_lifetime_license_has_no_expiry_and_keeps_access():
    owner = User.objects.create_user(username="family_owner", password="Passw0rd!")
    farm, license_obj = bootstrap_family_farm(owner=owner)
    assert license_obj.license_type == License.LicenseType.LIFETIME
    assert license_obj.ends_at is None
    assert license_obj.status == License.Status.ACTIVE
    assert farm.has_lifetime_license is True
    assert farm_has_saas_access(farm) is True


@pytest.mark.django_db
def test_expired_subscription_suspends_farm_but_not_lifetime():
    plans = ensure_default_plans()
    owner = User.objects.create_user(username="sub_owner", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme SaaS", slug="ferme-saas")
    add_owner_as_manager(farm=farm, user=owner)
    subscription = create_subscription_for_farm(
        farm=farm, plan=plans["monthly"], duration_days=30, user=owner
    )
    subscription.ends_at = timezone.now() - timedelta(days=40)
    subscription.grace_ends_at = timezone.now() - timedelta(days=30)
    subscription.save()

    refresh_subscription_status(subscription)
    farm.refresh_from_db()
    subscription.refresh_from_db()
    assert subscription.status == Subscription.Status.EXPIRED
    assert farm.status == Farm.Status.SUSPENDED
    assert farm_has_saas_access(farm) is False

    # Convert to lifetime — access restored, suspension rules must not apply.
    grant_lifetime_license(farm=farm, user=owner)
    farm.refresh_from_db()
    assert farm.has_lifetime_license is True
    assert farm.status == Farm.Status.ACTIVE
    assert farm_has_saas_access(farm) is True

    # Refreshing the old subscription must NOT re-suspend a lifetime farm.
    refresh_subscription_status(subscription)
    farm.refresh_from_db()
    assert farm.status == Farm.Status.ACTIVE
    assert farm_has_saas_access(farm) is True


@pytest.mark.django_db
def test_cannot_create_subscription_on_lifetime_farm():
    owner = User.objects.create_user(username="life_owner", password="Passw0rd!")
    farm, _ = bootstrap_family_farm(owner=owner)
    plans = ensure_default_plans()
    with pytest.raises(ValueError):
        create_subscription_for_farm(farm=farm, plan=plans["yearly"])


@pytest.mark.django_db
def test_cannot_suspend_lifetime_via_subscription_action():
    owner = User.objects.create_user(username="life2", password="Passw0rd!")
    farm, _ = bootstrap_family_farm(owner=owner)
    plans = ensure_default_plans()
    # Craft a dangling subscription row without going through create_subscription_for_farm
    subscription = Subscription.objects.create(
        farm=farm,
        plan=plans["monthly"],
        status=Subscription.Status.ACTIVE,
        starts_at=timezone.now() - timedelta(days=10),
        ends_at=timezone.now() + timedelta(days=20),
    )
    with pytest.raises(ValueError):
        suspend_subscription(subscription=subscription)


@pytest.mark.django_db
def test_platform_admin_can_manage_plans_non_admin_forbidden():
    admin = User.objects.create_user(
        username="saas_admin", password="Passw0rd!", is_platform_admin=True
    )
    user = User.objects.create_user(username="normal", password="Passw0rd!")
    client = APIClient()

    client.force_authenticate(user=user)
    denied = client.get("/api/saas/admin/plans/")
    assert denied.status_code == status.HTTP_403_FORBIDDEN

    client.force_authenticate(user=admin)
    ok = client.post("/api/saas/admin/plans/seed/")
    assert ok.status_code == status.HTTP_200_OK
    assert ok.data["count"] == 2

    listed = client.get("/api/saas/admin/plans/")
    assert listed.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_record_payment_and_list_farms_as_platform_admin():
    admin = User.objects.create_user(
        username="saas_admin2", password="Passw0rd!", is_platform_admin=True
    )
    owner = User.objects.create_user(username="pay_owner", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Pay", slug="ferme-pay")
    add_owner_as_manager(farm=farm, user=owner)
    plans = ensure_default_plans()
    subscription = create_subscription_for_farm(farm=farm, plan=plans["monthly"])

    client = APIClient()
    client.force_authenticate(user=admin)
    payment = client.post(
        "/api/saas/admin/payments/record/",
        {
            "farm_id": str(farm.id),
            "subscription_id": str(subscription.id),
            "amount_xof": "15000",
            "method": "MOBILE_MONEY",
            "reference": "MM-001",
        },
        format="json",
    )
    assert payment.status_code == status.HTTP_201_CREATED
    assert Decimal(payment.data["amount_xof"]) == Decimal("15000")

    farms = client.get("/api/saas/admin/farms/")
    assert farms.status_code == status.HTTP_200_OK
    assert any(item["slug"] == "ferme-pay" for item in farms.data["results"])


@pytest.mark.django_db
def test_plans_prices_are_data_not_enforced_by_code_constants():
    plans = ensure_default_plans()
    basic = plans["monthly"]
    basic.price_xof = Decimal("99999")
    basic.save()
    basic.refresh_from_db()
    assert basic.price_xof == Decimal("99999")
    # Business access does not depend on a hardcoded tariff.
    farm = Farm.objects.create(name="Ferme Prix", slug="ferme-prix")
    create_subscription_for_farm(farm=farm, plan=basic)
    assert farm_has_saas_access(farm) is True
