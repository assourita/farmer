"""Paiement Mobile Money en ligne (bac à sable et webhooks signés)."""

import hashlib
import hmac
import json
import time
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.invoicing.models import Invoice
from apps.payments.mobile_money import complete_intent
from apps.payments.models import Payment, PaymentIntent

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo():
    data = seed_demo_platform()
    farm = data["farm"]
    farm.settings.payment_methods = ["CASH", "MOBILE_MONEY"]
    farm.settings.save()
    data["invoice"] = Invoice.objects.create(
        farm=farm, number="FC-MM-1", invoice_type=Invoice.InvoiceType.CUSTOMER,
        status=Invoice.Status.ISSUED, partner=data["customer"], issued_at=timezone.localdate(),
        total_xof=Decimal("25000"),
    )
    return data


def manager(demo):
    c = APIClient()
    c.force_authenticate(demo["users"]["FARM_MANAGER"])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def start(demo, **extra):
    return manager(demo).post(
        "/api/payments/online/",
        {"invoice_id": str(demo["invoice"].id), "provider": "WAVE", "phone": "76001122", **extra},
        format="json",
    )


def test_sandbox_full_flow(demo):
    res = start(demo)
    assert res.status_code == 201, res.data
    assert res.data["sandbox"] is True and res.data["status"] == "PENDING"
    assert res.data["whatsapp_url"].startswith("https://wa.me/22376001122")
    url = res.data["checkout_url"]
    path = url[url.index("/api/"):]
    page = APIClient().get(path)
    assert page.status_code == 200 and b"25 000" in page.content
    done = APIClient().post(path, {"r": "ok"})
    assert done.status_code == 200
    intent = PaymentIntent.objects.get(id=res.data["id"])
    assert intent.status == "SUCCEEDED" and intent.payment is not None
    demo["invoice"].refresh_from_db()
    assert demo["invoice"].status == Invoice.Status.PAID
    assert intent.payment.method == Payment.Method.MOBILE_MONEY
    # Rejouer ne crée pas un second paiement.
    APIClient().post(path, {"r": "ok"})
    complete_intent(intent.id, status="SUCCEEDED")
    assert Payment.objects.filter(intent__isnull=False).count() == 1


def test_refusal_and_amount_checks(demo):
    assert start(demo, amount_xof="999999").status_code == 400
    res = start(demo, amount_xof="10000")
    url = res.data["checkout_url"]
    APIClient().post(url[url.index("/api/"):], {"r": "ko"})
    assert PaymentIntent.objects.get(id=res.data["id"]).status == "FAILED"
    demo["invoice"].refresh_from_db()
    assert demo["invoice"].amount_paid_xof == 0


def test_method_must_be_allowed(demo):
    demo["farm"].settings.payment_methods = ["CASH"]
    demo["farm"].settings.save()
    assert start(demo).status_code == 400


def test_expired_intent(demo):
    res = start(demo)
    PaymentIntent.objects.filter(id=res.data["id"]).update(expires_at=timezone.now() - timedelta(minutes=1))
    detail = manager(demo).get(f"/api/payments/online/{res.data['id']}/")
    assert detail.data["status"] == "EXPIRED"


def test_wave_webhook_signature(demo, monkeypatch):
    monkeypatch.setenv("WAVE_WEBHOOK_SECRET", "secret-test")
    intent = PaymentIntent.objects.create(
        farm=demo["farm"], invoice=demo["invoice"], provider="WAVE", backend="wave",
        amount_xof=Decimal("25000"), expires_at=timezone.now() + timedelta(minutes=30),
    )
    body = json.dumps({"type": "checkout.session.completed",
                       "data": {"id": "cos-1", "client_reference": str(intent.id), "transaction_id": "T1"}})
    ts = str(int(time.time()))
    bad = APIClient().post("/api/payments/online/webhook/wave/", body, content_type="application/json",
                           HTTP_WAVE_SIGNATURE=f"t={ts},v1=faux")
    assert bad.status_code == 400
    sig = hmac.new(b"secret-test", (ts + body).encode(), hashlib.sha256).hexdigest()
    ok = APIClient().post("/api/payments/online/webhook/wave/", body, content_type="application/json",
                          HTTP_WAVE_SIGNATURE=f"t={ts},v1={sig}")
    assert ok.status_code == 200
    intent.refresh_from_db()
    assert intent.status == "SUCCEEDED" and intent.payment.mm_transaction_ref == "T1"
