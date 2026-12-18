from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.employees.models import Employee
from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.invoicing.models import Invoice
from apps.partners.models import BusinessPartner
from apps.payments.services import partner_balance
from apps.purchasing.models import PurchaseRequest, PurchaseRequestItem
from apps.sales.models import SalesOrder
from apps.tasks.models import Task

pytestmark = pytest.mark.django_db


@pytest.fixture
def ctx(db):
    user = get_user_model().objects.create_user(username="listes", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Listes", slug="ferme-listes")
    add_owner_as_manager(farm=farm, user=user)
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return client, farm, user


def test_page_size_is_adjustable_and_capped(ctx):
    client, farm, _ = ctx
    BusinessPartner.objects.bulk_create(
        BusinessPartner(farm=farm, name=f"P{i:03}", partner_type="CLIENT")
        for i in range(520)
    )
    assert len(client.get("/api/partners/").data["results"]) == 25
    assert len(client.get("/api/partners/?page_size=100").data["results"]) == 100
    capped = client.get("/api/partners/?page_size=9999").data
    assert len(capped["results"]) == 500
    assert capped["count"] == 520


def test_partner_list_balances_match_partner_balance(ctx):
    client, farm, _ = ctx
    partner = BusinessPartner.objects.create(
        farm=farm, name="Awa", partner_type="CLIENT_SUPPLIER"
    )
    rows = [
        ("CUSTOMER", "ISSUED", 1000, 400),
        ("CUSTOMER", "ISSUED", 500, 0),
        ("CUSTOMER", "CANCELLED", 9000, 0),
        ("SUPPLIER", "ISSUED", 700, 100),
    ]
    for i, (kind, status, total, paid) in enumerate(rows):
        Invoice.objects.create(
            farm=farm, partner=partner, number=f"F{i}", invoice_type=kind,
            status=status, total_xof=total, amount_paid_xof=paid,
            issued_at=date(2026, 12, 1),
        )
    row = client.get("/api/partners/").data["results"][0]
    expected = partner_balance(farm=farm, partner=partner)
    assert Decimal(row["receivable_xof"]) == Decimal(expected["receivable_xof"]) == 1100
    assert Decimal(row["payable_xof"]) == Decimal(expected["payable_xof"]) == 600


def test_purchase_requests_are_searchable_by_item(ctx):
    client, farm, user = ctx
    supplier = BusinessPartner.objects.create(
        farm=farm, name="Aliments du Niger", partner_type="SUPPLIER"
    )
    for number, text in (("DA-1", "Maïs concassé"), ("DA-2", "Seringues")):
        request = PurchaseRequest.objects.create(
            farm=farm, number=number, supplier=supplier, requested_by=user
        )
        for _ in range(2):
            PurchaseRequestItem.objects.create(
                farm=farm, request=request, description=text, quantity=1,
                unit_price_xof=1, line_total_xof=1,
            )
    data = client.get("/api/purchasing/requests/?search=Seringues").data
    assert [r["number"] for r in data["results"]] == ["DA-2"]
    assert data["results"][0]["supplier_name"] == "Aliments du Niger"
    assert data["results"][0]["requested_by_name"] == "listes"


def test_sales_orders_say_if_they_are_invoiced(ctx):
    client, farm, user = ctx
    customer = BusinessPartner.objects.create(
        farm=farm, name="Hôtel Kanaga", partner_type="CLIENT"
    )
    open_order = SalesOrder.objects.create(
        farm=farm, number="CV-1", customer=customer, ordered_at=date(2026, 12, 1)
    )
    billed = SalesOrder.objects.create(
        farm=farm, number="CV-2", customer=customer, ordered_at=date(2026, 12, 2)
    )
    for order, status in ((billed, "ISSUED"), (open_order, "CANCELLED")):
        Invoice.objects.create(
            farm=farm,
            number=f"FC-{order.number}",
            invoice_type="CUSTOMER",
            status=status,
            partner=customer,
            sales_order=order,
            issued_at=date(2026, 12, 3),
        )
    rows = client.get("/api/sales/orders/", {"search": "kanaga"}).data["results"]
    assert {r["number"]: r["is_invoiced"] for r in rows} == {"CV-1": False, "CV-2": True}
    assert rows[0]["customer_name"] == "Hôtel Kanaga"


def test_tasks_can_be_listed_for_one_week(ctx):
    client, farm, user = ctx
    for title, day in (("avant", 13), ("lundi", 14), ("dimanche", 20), ("après", 21)):
        Task.objects.create(
            farm=farm, title=title, due_at=datetime(2026, 12, day, 8, tzinfo=UTC)
        )
    res = client.get(
        "/api/tasks/",
        {"due_at__gte": "2026-12-14T00:00:00Z", "due_at__lt": "2026-12-21T00:00:00Z"},
    )
    assert {t["title"] for t in res.data["results"]} == {"lundi", "dimanche"}


def test_mine_keeps_my_tasks_and_unassigned_ones(ctx):
    client, farm, user = ctx
    me = Employee.objects.create(farm=farm, first_name="Oumar", last_name="K", user=user)
    other = Employee.objects.create(farm=farm, first_name="Awa", last_name="D")
    for title, employee in (("à moi", me), ("à Awa", other), ("à prendre", None)):
        Task.objects.create(farm=farm, title=title, assigned_employee=employee)
    res = client.get("/api/tasks/", {"mine": "1"})
    assert {t["title"] for t in res.data["results"]} == {"à moi", "à prendre"}


def test_manager_sees_the_eggs_of_the_day(ctx):
    client, farm, user = ctx
    assert client.get("/api/eggs/summary/today/").status_code == 200
    assert client.get("/api/eggs/collections/").status_code == 200
