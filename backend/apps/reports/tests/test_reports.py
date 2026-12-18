from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.inventory.models import InventoryItem
from apps.invoicing.models import Invoice, InvoiceItem
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.payments.models import Payment
from apps.species.models import Species
from apps.treasury.models import CashAccount, FinancialTransaction

User = get_user_model()


@pytest.fixture
def report_ctx(db):
    user = User.objects.create_user(username="gerant_rep", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Rapports", slug="ferme-rapports")
    add_owner_as_manager(farm=farm, user=user)
    species = Species.objects.create(code=Species.Code.CATTLE, name="Bovins")
    Animal.objects.create(
        farm=farm,
        internal_id="A-001",
        species=species,
        status=Animal.Status.ACTIVE,
    )
    InventoryItem.objects.create(
        farm=farm,
        code="FEED-1",
        name="Aliment",
        quantity_on_hand=Decimal("5"),
        alert_threshold=Decimal("10"),
        indicative_purchase_price=Decimal("1000"),
    )
    CashAccount.objects.create(
        farm=farm, code="CAISSE", name="Caisse principale", balance_xof=Decimal("50000")
    )
    partner = BusinessPartner.objects.create(
        farm=farm, name="Client Test", partner_type="CLIENT"
    )
    invoice = Invoice.objects.create(
        farm=farm,
        number="FAC-001",
        invoice_type=Invoice.InvoiceType.CUSTOMER,
        status=Invoice.Status.ISSUED,
        partner=partner,
        issued_at=date.today(),
        subtotal_xof=Decimal("10000"),
        total_xof=Decimal("10000"),
        amount_paid_xof=Decimal("0"),
    )
    InvoiceItem.objects.create(
        farm=farm,
        invoice=invoice,
        description="Vente animal",
        quantity=Decimal("1"),
        unit="tête",
        unit_price_xof=Decimal("10000"),
        line_total_xof=Decimal("10000"),
    )
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {"client": client, "farm": farm, "invoice": invoice}


@pytest.mark.django_db
def test_reports_dashboard_bundle(report_ctx):
    res = report_ctx["client"].get("/api/reports/dashboard/")
    assert res.status_code == status.HTTP_200_OK
    assert res.data["livestock"]["total_animals"] == 1
    assert res.data["inventory"]["low_stock_count"] == 1
    assert res.data["finance"]["treasury_total_xof"] == "50000"
    assert res.data["commercial"]["customer_receivable_xof"] == "10000"


@pytest.mark.django_db
def test_owner_period_snapshot_api(report_ctx):
    today = date.today().isoformat()
    res = report_ctx["client"].get(
        "/api/reports/owner-period/",
        {"from": today, "to": today},
    )
    assert res.status_code == status.HTTP_200_OK
    assert "aviculture" in res.data
    assert "oeufs_nets" in res.data["aviculture"]
    assert "finance" in res.data
    assert "creances_xof" in res.data["finance"]
    assert "dettes_xof" in res.data["finance"]
    assert res.data["period_start"] == today
    assert res.data["period_end"] == today


@pytest.mark.django_db
def test_invoice_pdf_download(report_ctx):
    invoice_id = report_ctx["invoice"].id
    res = report_ctx["client"].get(f"/api/reports/invoices/{invoice_id}/pdf/")
    assert res.status_code == status.HTTP_200_OK
    assert res["Content-Type"] == "application/pdf"
    assert res.content[:4] == b"%PDF"


@pytest.mark.django_db
def test_accounting_export_csv(report_ctx):
    farm = report_ctx["farm"]
    account = CashAccount.objects.get(farm=farm, code="CAISSE")
    partner = BusinessPartner.objects.get(farm=farm, name="Client Test")
    now = timezone.now()
    Payment.objects.create(
        farm=farm,
        reference="PAY-ENC-1",
        direction=Payment.Direction.INBOUND,
        method=Payment.Method.CASH,
        status=Payment.Status.CONFIRMED,
        amount_xof=Decimal("25000"),
        partner=partner,
        cash_account=account,
        paid_at=now,
        notes="Encaissement test",
    )
    FinancialTransaction.objects.create(
        farm=farm,
        account=account,
        tx_type=FinancialTransaction.TxType.OUT,
        amount_xof=Decimal("5000"),
        balance_after_xof=Decimal("45000"),
        category="DIVERS",
        reference="TX-OUT-1",
        notes="Sortie manuelle",
        occurred_at=now,
    )
    # Juste après minuit, la date du PC et celle de la ferme (Bamako) diffèrent.
    days = sorted({date.today(), timezone.localdate()})
    res = report_ctx["client"].get(
        "/api/reports/accounting-export/",
        {"from": days[0].isoformat(), "to": days[-1].isoformat()},
    )
    assert res.status_code == status.HTTP_200_OK
    assert "text/csv" in res["Content-Type"]
    assert "attachment" in res["Content-Disposition"]
    body = res.content.decode("utf-8-sig")
    assert "date;piece;journal;libelle" in body
    assert "PAY-ENC-1" in body
    assert "ENC" in body
    assert "TX-OUT-1" in body
    assert "FAC-001" in body
    assert "VENTES" in body


@pytest.mark.django_db
def test_accounting_export_invalid_dates(report_ctx):
    res = report_ctx["client"].get(
        "/api/reports/accounting-export/",
        {"from": "not-a-date", "to": "2026-01-01"},
    )
    assert res.status_code == status.HTTP_400_BAD_REQUEST
