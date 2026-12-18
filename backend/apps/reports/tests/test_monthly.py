"""Rapport mensuel PDF du propriétaire."""

import pytest
from django.core import mail
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.reports.monthly import month_bounds

pytestmark = pytest.mark.django_db


def test_month_bounds():
    assert [d.isoformat() for d in month_bounds("2026-02")] == ["2026-02-01", "2026-02-28"]
    start, end = month_bounds(None)
    assert start.day == 1 and end >= start


def test_pdf_endpoint_and_rights():
    demo = seed_demo_platform()
    c = APIClient()
    c.force_authenticate(demo["users"]["OWNER"])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    res = c.get("/api/reports/monthly/pdf/?month=2026-12")
    assert res.status_code == 200 and res.content[:4] == b"%PDF"
    assert c.get("/api/reports/monthly/pdf/?month=nimp").status_code == 400
    emp = APIClient()
    emp.force_authenticate(demo["users"]["EMPLOYEE"])
    emp.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    assert emp.get("/api/reports/monthly/pdf/").status_code == 403


def test_command_emails_owner():
    demo = seed_demo_platform()
    owner = demo["users"]["OWNER"]
    owner.email = "proprio@example.org"
    owner.save()
    call_command("send_monthly_reports", month="2026-11")
    assert any(m.to == ["proprio@example.org"] and m.attachments for m in mail.outbox)
