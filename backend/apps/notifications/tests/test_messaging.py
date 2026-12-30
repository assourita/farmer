"""Factures par WhatsApp, relances de créances, alertes de vaccination."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.invoicing.models import Invoice
from apps.notifications.backends import console_outbox, normalize_phone
from apps.notifications.messages import invoice_share_token
from apps.notifications.models import OutboundMessage

pytestmark = pytest.mark.django_db
TODAY = timezone.localdate()


@pytest.fixture
def demo():
    data = seed_demo_platform()
    data["customer"].phone = "76 00 11 22"
    data["customer"].save()
    data["invoice"] = Invoice.objects.create(
        farm=data["farm"], number="FC-TEST-1", invoice_type=Invoice.InvoiceType.CUSTOMER,
        status=Invoice.Status.ISSUED, partner=data["customer"],
        issued_at=TODAY - timedelta(days=40), due_at=TODAY - timedelta(days=10),
        total_xof=Decimal("150000"), amount_paid_xof=Decimal("50000"),
    )
    return data


def client_for(demo, code="FARM_MANAGER"):
    c = APIClient()
    c.force_authenticate(demo["users"][code])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def test_normalize_phone():
    assert normalize_phone("76 12 34 56") == "22376123456"
    assert normalize_phone("+221 77 123 45 67") == "221771234567"
    assert normalize_phone("00225 07 07 07 07 07") == "2250707070707"


def test_send_invoice_without_provider_returns_link(demo):
    res = client_for(demo).post(f"/api/messaging/invoices/{demo['invoice'].id}/send/", {})
    assert res.status_code == 200
    assert res.data["sent"] is False
    assert res.data["whatsapp_url"].startswith("https://wa.me/22376001122?text=")
    assert "100 000 FCFA" in res.data["message"]


def test_send_invoice_with_provider(demo, monkeypatch):
    monkeypatch.setenv("MESSAGING_BACKEND", "console")
    monkeypatch.setattr("apps.notifications.views.is_live", lambda: True)
    res = client_for(demo).post(f"/api/messaging/invoices/{demo['invoice'].id}/send/", {"receipt": True})
    assert res.status_code == 200 and res.data["sent"] is True
    assert OutboundMessage.objects.filter(kind="receipt").count() == 1


def test_shared_pdf_link(demo):
    token = invoice_share_token(demo["invoice"])
    res = APIClient().get(f"/api/reports/invoices/shared/{token}/")
    assert res.status_code == 200
    assert res["Content-Type"] == "application/pdf"
    assert APIClient().get("/api/reports/invoices/shared/faux/").status_code == 404


def test_reminders_list_and_cooldown(demo, monkeypatch):
    res = client_for(demo).get("/api/messaging/reminders/")
    assert res.status_code == 200
    row = next(r for r in res.data["results"] if r["number"] == "FC-TEST-1")
    assert row["remaining_xof"] == 100000 and row["whatsapp_url"]
    # Sans fournisseur, l'envoi groupé est refusé : liens WhatsApp seulement.
    assert client_for(demo).post("/api/messaging/reminders/", {}, format="json").status_code == 409

    from apps.notifications.reminders import send_receivable_reminders

    first = send_receivable_reminders(demo["farm"])
    assert any(s["invoice"] == "FC-TEST-1" for s in first["sent"])
    assert "échue depuis 10 jours" in console_outbox[-1]["message"]
    second = send_receivable_reminders(demo["farm"])
    assert not any(s["invoice"] == "FC-TEST-1" for s in second["sent"])


def test_vaccine_alerts_and_command(demo):
    from apps.health.models import HealthRecord

    HealthRecord.objects.create(
        farm=demo["farm"], batch=demo["batch"], record_type=HealthRecord.RecordType.VACCINATION,
        recorded_at=TODAY - timedelta(days=30), diagnosis="Newcastle",
        next_action_at=TODAY + timedelta(days=1),
        validation_status=HealthRecord.ValidationStatus.VALIDATED,
    )
    manager = demo["users"]["FARM_MANAGER"]
    manager.phone = "66 55 44 33"
    manager.save()
    res = client_for(demo).get("/api/messaging/vaccines/")
    assert res.status_code == 200
    assert res.data["items"] and "Vaccinations" in res.data["message"]
    assert any(r["phone"] == "66 55 44 33" for r in res.data["recipients"])
    call_command("send_reminders")
    assert OutboundMessage.objects.filter(kind="vaccine", to="22366554433").count() == 1
    call_command("send_reminders")  # pas de doublon le même jour
    assert OutboundMessage.objects.filter(kind="vaccine", to="22366554433").count() == 1
