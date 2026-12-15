from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm, FarmSettings
from apps.farms.regional import (
    assert_payment_method_allowed,
    currency_label,
    format_farm_date,
)
from apps.farms.services import add_owner_as_manager
from apps.partners.models import BusinessPartner
from apps.payments.models import Payment
from apps.payments.services import record_payment
from apps.treasury.models import CashAccount

User = get_user_model()


@pytest.fixture
def regional_ctx(db):
    user = User.objects.create_user(username="admin_reg", password="Passw0rd!")
    farm = Farm.objects.create(
        name="Ferme Régionale", slug="ferme-regionale", code="FR-REG-1"
    )
    add_owner_as_manager(farm=farm, user=user)
    settings, _ = FarmSettings.objects.get_or_create(farm=farm)
    settings.payment_methods = ["CASH", "MOBILE_MONEY"]
    settings.date_format = "DD/MM/YYYY"
    settings.currency = "XOF"
    settings.eggs_per_tray = 30
    settings.save()
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {"client": client, "farm": farm, "user": user, "settings": settings}


@pytest.mark.django_db
def test_get_patch_farm_settings(regional_ctx):
    client = regional_ctx["client"]
    res = client.get("/api/farms/settings/")
    assert res.status_code == status.HTTP_200_OK
    assert res.data["currency"] == "XOF"
    assert res.data["eggs_per_tray"] == 30

    patch = client.patch(
        "/api/farms/settings/",
        {
            "eggs_per_tray": 24,
            "date_format": "YYYY-MM-DD",
            "payment_methods": ["CASH", "CHECK"],
            "invoice_numbering_auto": False,
        },
        format="json",
    )
    assert patch.status_code == status.HTTP_200_OK
    assert patch.data["eggs_per_tray"] == 24
    assert patch.data["date_format"] == "YYYY-MM-DD"
    assert patch.data["invoice_numbering_auto"] is False
    assert "CHECK" in patch.data["payment_methods"]


@pytest.mark.django_db
def test_payment_method_restricted(regional_ctx):
    farm = regional_ctx["farm"]
    with pytest.raises(ValueError):
        assert_payment_method_allowed(farm, "CHECK")
    assert assert_payment_method_allowed(farm, "CASH") == Payment.Method.CASH
    with pytest.raises(ValueError):
        assert_payment_method_allowed(farm, "BANK_TRANSFER")


@pytest.mark.django_db
def test_record_payment_uses_currency_and_methods(regional_ctx):
    farm = regional_ctx["farm"]
    user = regional_ctx["user"]
    account = CashAccount.objects.create(
        farm=farm, code="CAISSE", name="Caisse", balance_xof=Decimal("0")
    )
    partner = BusinessPartner.objects.create(
        farm=farm, name="Client R", partner_type="CLIENT"
    )
    payment = record_payment(
        farm=farm,
        direction=Payment.Direction.INBOUND,
        method="CASH",
        amount_xof=Decimal("1000"),
        paid_at=timezone.now(),
        partner=partner,
        cash_account=account,
        user=user,
    )
    assert payment.currency == "XOF"
    with pytest.raises(ValueError):
        record_payment(
            farm=farm,
            direction=Payment.Direction.INBOUND,
            method="CHECK",
            amount_xof=Decimal("500"),
            paid_at=timezone.now(),
            partner=partner,
            cash_account=account,
            user=user,
        )


@pytest.mark.django_db
def test_format_and_currency_helpers(regional_ctx):
    farm = regional_ctx["farm"]
    assert currency_label(farm) == "FCFA"
    assert format_farm_date(farm, date(2026, 3, 5)) == "05/03/2026"
    regional_ctx["settings"].date_format = "YYYY-MM-DD"
    regional_ctx["settings"].save()
    assert format_farm_date(farm, date(2026, 3, 5)) == "2026-03-05"
