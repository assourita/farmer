"""Étape 3 : vente rapide, catalogue, factures en retard, jours de stock restants."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.batches.models import AnimalBatch
from apps.catalog.models import Product
from apps.farms.models import Farm, FarmMembership
from apps.inventory.models import InventoryItem, StockMovement
from apps.inventory.services import apply_stock_movement
from apps.invoicing.models import Invoice
from apps.partners.models import BusinessPartner
from apps.permissions.services import provision_farm_roles
from apps.species.models import Species
from apps.species.services import ensure_default_species_and_breeds

pytestmark = pytest.mark.django_db


@pytest.fixture
def ctx(db):
    farm = Farm.objects.create(name="Ferme Ventes", slug="ferme-ventes")
    roles = provision_farm_roles(farm)
    ensure_default_species_and_breeds()
    clients = {}
    for code in ("SALES", "STOREKEEPER", "ACCOUNTANT"):
        user = get_user_model().objects.create(username=f"v_{code.lower()}")
        FarmMembership.objects.create(farm=farm, user=user, role=roles[code], is_active=True)
        c = APIClient()
        c.force_authenticate(user=user)
        c.credentials(HTTP_X_FARM_ID=str(farm.id))
        clients[code] = c
    eggs = InventoryItem.objects.create(
        farm=farm, code="OEUFS", name="Œufs", unit="plateau", alert_threshold=Decimal("10")
    )
    apply_stock_movement(farm=farm, item=eggs, movement_type="IN", quantity=Decimal("50"))
    product = Product.objects.create(
        farm=farm,
        code="P-OEUF",
        name="Œufs moyens",
        unit="plateau",
        sale_price_xof=Decimal("2500"),
        track_stock=True,
        inventory_item=eggs,
    )
    batch = AnimalBatch.objects.create(
        farm=farm,
        code="C-04",
        name="Poulets de chair",
        species=Species.objects.get(code="POULTRY"),
        formed_at=date.today(),
        initial_count=100,
        current_count=100,
    )
    customer = BusinessPartner.objects.create(farm=farm, name="Le Baobab", partner_type="CLIENT", phone="+22366000040")
    supplier = BusinessPartner.objects.create(farm=farm, name="Provenderie", partner_type="SUPPLIER")
    return {
        "farm": farm, "c": clients, "eggs": eggs, "product": product,
        "batch": batch, "customer": customer, "supplier": supplier,
    }


def _sale(ctx, lines, **extra):
    body = {"customer": str(ctx["customer"].id), "lines": lines, **extra}
    return ctx["c"]["SALES"].post("/api/sales/quick-sale/", body, format="json")


def test_quick_sale_delivers_and_invoices(ctx):
    res = _sale(
        ctx,
        [
            {"product": str(ctx["product"].id), "quantity": "20", "unit_price_xof": "2500"},
            {"batch": str(ctx["batch"].id), "quantity": "10", "unit_price_xof": "3000"},
        ],
        due_days=15,
    )
    assert res.status_code == 201, res.data
    assert res.data["order"]["total_xof"] == "80000"
    assert res.data["invoice"]["total_xof"] == "80000"
    assert res.data["invoice"]["due_at"] == str(timezone.localdate() + timedelta(days=15))
    ctx["eggs"].refresh_from_db()
    ctx["batch"].refresh_from_db()
    assert ctx["eggs"].quantity_on_hand == Decimal("30")
    assert ctx["batch"].current_count == 90


def test_quick_sale_is_all_or_nothing(ctx):
    res = _sale(ctx, [{"product": str(ctx["product"].id), "quantity": "60", "unit_price_xof": "2500"}])
    assert res.status_code == 400
    assert "insuffisant" in res.data["detail"]
    ctx["eggs"].refresh_from_db()
    assert ctx["eggs"].quantity_on_hand == Decimal("50")
    assert not Invoice.objects.filter(farm=ctx["farm"]).exists()


def test_quick_sale_refuses_supplier_and_storekeeper(ctx):
    line = [{"product": str(ctx["product"].id), "quantity": "1", "unit_price_xof": "2500"}]
    body = {"customer": str(ctx["supplier"].id), "lines": line}
    assert ctx["c"]["SALES"].post("/api/sales/quick-sale/", body, format="json").status_code == 400
    body["customer"] = str(ctx["customer"].id)
    assert ctx["c"]["STOREKEEPER"].post("/api/sales/quick-sale/", body, format="json").status_code == 403


def test_catalog_shows_sellable_stock(ctx):
    data = ctx["c"]["SALES"].get("/api/sales/catalog/").data
    assert data["products"][0]["available"] == "50.000"
    assert data["batches"][0]["current_count"] == 100


def test_overdue_invoices_and_phone_for_reminders(ctx):
    assert _sale(ctx, [{"product": str(ctx["product"].id), "quantity": "2", "unit_price_xof": "2500"}]).status_code == 201
    inv = Invoice.objects.get(farm=ctx["farm"])
    client = ctx["c"]["ACCOUNTANT"]
    assert client.get("/api/invoices/?overdue=1").data["count"] == 0
    inv.due_at = timezone.localdate() - timedelta(days=5)
    inv.save(update_fields=["due_at"])
    data = client.get("/api/invoices/?overdue=1").data
    assert data["count"] == 1
    assert data["results"][0]["days_overdue"] == 5
    assert data["results"][0]["partner_phone"] == "+22366000040"


def test_days_of_stock_left(ctx):
    apply_stock_movement(
        farm=ctx["farm"], item=ctx["eggs"], movement_type="OUT", quantity=Decimal("30"),
        moved_at=timezone.now() - timedelta(days=3),
    )
    # 30 sorties sur 30 jours = 1 par jour ; il en reste 20.
    rows = ctx["c"]["STOREKEEPER"].get("/api/inventory/items/").data["results"]
    eggs = next(r for r in rows if r["code"] == "OEUFS")
    assert eggs["avg_daily_out"] == "1.00"
    assert eggs["days_left"] == 20
    assert eggs["suggested_qty"] == 10
    assert StockMovement.objects.filter(item=ctx["eggs"]).count() == 2
