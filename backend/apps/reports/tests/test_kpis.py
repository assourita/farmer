"""Indicateurs d'élevage, alertes et prévisions."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.batches.models import BatchEvent
from apps.eggs.models import EggCollection, FeedConsumption
from apps.farms.demo_seed import seed_demo_platform
from apps.invoicing.models import Invoice
from apps.reports.kpis import breeding_kpis, forecasts

pytestmark = pytest.mark.django_db
TODAY = date.today()


@pytest.fixture
def demo():
    data = seed_demo_platform()
    batch = data["batch"]
    EggCollection.objects.filter(batch=batch).delete()
    for i in range(10):
        EggCollection.objects.create(
            farm=data["farm"], batch=batch, collected_at=TODAY - timedelta(days=i),
            quantity=300, broken=15,
        )
        FeedConsumption.objects.create(
            farm=data["farm"], batch=batch, item=data["feed"],
            quantity=Decimal("55"), total_cost_xof=Decimal("13750"),
            consumed_at=TODAY - timedelta(days=i),
        )
    BatchEvent.objects.create(
        farm=data["farm"], batch=batch, event_type=BatchEvent.EventType.DEATH,
        quantity=-12, event_date=TODAY - timedelta(days=2),
    )
    return data


def client_for(demo, code):
    c = APIClient()
    c.force_authenticate(demo["users"][code])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def test_layer_metrics_and_alerts(demo):
    data = breeding_kpis(farm=demo["farm"], start=TODAY - timedelta(days=9), end=TODAY)
    row = next(r for r in data["batches"] if r["code"] == demo["batch"].code)
    head = demo["batch"].current_count + 6  # 482 + 12/2
    assert row["laying_rate_pct"] == round(3000 / (head * 10) * 100, 1)
    assert row["broken_pct"] == 5.0
    assert row["cost_per_egg_xof"] == round(137500 / 2850, 1)
    assert row["feed_conversion_egg"] == round(550 / (2850 * 0.06), 2)
    codes = {a["code"] for a in data["alerts"]}
    # 62 % de ponte, 5 % de casse, 3.2 d'indice : tout est hors référence.
    assert {"laying_rate_pct", "broken_pct", "feed_conversion_egg", "mortality_pct_month"} <= codes
    assert len(data["daily"]) == 10
    assert data["summary"]["eggs"] == 3000


def test_forecasts_feed_and_cash(demo):
    farm = demo["farm"]
    Invoice.objects.create(
        farm=farm, number="F-T-1", invoice_type=Invoice.InvoiceType.SUPPLIER,
        status=Invoice.Status.ISSUED, partner=demo["supplier"], issued_at=TODAY,
        due_at=TODAY + timedelta(days=5), total_xof=Decimal("99999999"),
    )
    data = forecasts(farm=farm)
    assert any(item["code"] == "ALIM-MAIS" for item in data["feed"])
    assert data["cash"]["payable_due_xof"] >= 99999999
    assert any(a["code"] == "cash_low_point" for a in data["alerts"])


def test_api_hides_money_without_rights(demo):
    res = client_for(demo, "FARM_MANAGER").get("/api/reports/kpis/")
    assert res.status_code == 200
    assert "cost_per_egg_xof" in res.data["summary"]
    vet = client_for(demo, "VET").get("/api/reports/kpis/")
    if vet.status_code == 200:
        assert "cost_per_egg_xof" not in vet.data["summary"]
    fc = client_for(demo, "STOREKEEPER").get("/api/reports/forecasts/")
    if fc.status_code == 200:
        assert "cash" not in fc.data


def test_bad_dates(demo):
    res = client_for(demo, "FARM_MANAGER").get("/api/reports/kpis/?from=hier")
    assert res.status_code == 400
