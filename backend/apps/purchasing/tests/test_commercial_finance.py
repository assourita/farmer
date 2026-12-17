from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm, FarmMembership
from apps.farms.services import add_owner_as_manager
from apps.permissions.models import Role
from apps.purchasing.models import PurchaseRequest

User = get_user_model()


@pytest.fixture
def commercial_ctx(db):
    manager = User.objects.create_user(username="gerant_com", password="Passw0rd!")
    employee = User.objects.create_user(username="employe_com", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Commerciale", slug="ferme-com")
    add_owner_as_manager(farm=farm, user=manager)
    emp_role = Role.objects.get(farm=farm, code=Role.SystemCode.EMPLOYEE)
    FarmMembership.objects.create(
        farm=farm, user=employee, role=emp_role, is_active=True
    )

    def client_for(user):
        c = APIClient()
        c.force_authenticate(user=user)
        c.credentials(HTTP_X_FARM_ID=str(farm.id))
        return c

    return {
        "farm": farm,
        "manager": manager,
        "employee": employee,
        "manager_client": client_for(manager),
        "employee_client": client_for(employee),
    }


@pytest.mark.django_db
def test_purchase_approval_only_manager_and_not_self(commercial_ctx):
    emp = commercial_ctx["employee_client"]
    mgr = commercial_ctx["manager_client"]

    supplier = mgr.post(
        "/api/partners/",
        {"name": "Fournisseur Maïs", "partner_type": "SUPPLIER"},
        format="json",
    )
    assert supplier.status_code == status.HTTP_201_CREATED

    product = mgr.post(
        "/api/catalog/products/",
        {
            "code": "ALIM-MAIS",
            "name": "Maïs grain",
            "product_type": "FEED",
            "unit": "kg",
            "purchase_price_xof": "200",
        },
        format="json",
    )
    assert product.status_code == status.HTTP_201_CREATED

    pr = emp.post(
        "/api/purchasing/requests/",
        {
            "category": "FEED",
            "supplier": supplier.data["id"],
            "notes": "Réappro",
            "items": [
                {
                    "product": product.data["id"],
                    "description": "Maïs",
                    "quantity": "100",
                    "unit": "kg",
                    "unit_price_xof": "200",
                }
            ],
        },
        format="json",
    )
    assert pr.status_code == status.HTTP_201_CREATED
    assert pr.data["status"] == "DRAFT"
    assert Decimal(pr.data["total_estimated_xof"]) == Decimal("20000")

    submitted = emp.post(f"/api/purchasing/requests/{pr.data['id']}/submit/")
    assert submitted.status_code == status.HTTP_200_OK
    assert submitted.data["status"] == "PENDING_APPROVAL"

    # Employee cannot approve
    denied = emp.post(f"/api/purchasing/requests/{pr.data['id']}/approve/")
    assert denied.status_code == status.HTTP_403_FORBIDDEN

    # Manager can approve
    approved = mgr.post(f"/api/purchasing/requests/{pr.data['id']}/approve/")
    assert approved.status_code == status.HTTP_200_OK
    assert approved.data["status"] == "APPROVED"

    order = mgr.post(f"/api/purchasing/requests/{pr.data['id']}/create-order/")
    assert order.status_code == status.HTTP_201_CREATED
    assert order.data["status"] == "CONFIRMED"

    # Manager cannot approve own request
    own = mgr.post(
        "/api/purchasing/requests/",
        {
            "category": "OTHER",
            "supplier": supplier.data["id"],
            "items": [
                {
                    "description": "Service",
                    "quantity": "1",
                    "unit_price_xof": "5000",
                }
            ],
        },
        format="json",
    )
    mgr.post(f"/api/purchasing/requests/{own.data['id']}/submit/")
    self_approve = mgr.post(f"/api/purchasing/requests/{own.data['id']}/approve/")
    assert self_approve.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_reject_blocks_order_creation(commercial_ctx):
    emp = commercial_ctx["employee_client"]
    mgr = commercial_ctx["manager_client"]
    supplier = mgr.post(
        "/api/partners/",
        {"name": "Fournisseur X", "partner_type": "SUPPLIER"},
        format="json",
    ).data
    pr = emp.post(
        "/api/purchasing/requests/",
        {
            "category": "OTHER",
            "supplier": supplier["id"],
            "items": [{"description": "Item", "quantity": "1", "unit_price_xof": "1000"}],
        },
        format="json",
    ).data
    emp.post(f"/api/purchasing/requests/{pr['id']}/submit/")
    rejected = mgr.post(
        f"/api/purchasing/requests/{pr['id']}/reject/",
        {"reason": "Budget insuffisant"},
        format="json",
    )
    assert rejected.status_code == status.HTTP_200_OK
    assert rejected.data["status"] == "REJECTED"
    denied = emp.post(f"/api/purchasing/requests/{pr['id']}/create-order/")
    assert denied.status_code == status.HTTP_403_FORBIDDEN
    order = mgr.post(f"/api/purchasing/requests/{pr['id']}/create-order/")
    assert order.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_invoice_partial_payment_and_treasury(commercial_ctx):
    client = commercial_ctx["manager_client"]
    partner = client.post(
        "/api/partners/",
        {"name": "Client Bamako", "partner_type": "CLIENT"},
        format="json",
    ).data
    account = client.post(
        "/api/treasury/accounts/",
        {"code": "CAISSE", "name": "Caisse principale", "account_type": "CASH"},
        format="json",
    ).data
    # Seed cash
    client.post(
        "/api/treasury/movements/",
        {
            "account_id": account["id"],
            "tx_type": "IN",
            "amount_xof": "100000",
            "category": "OUVERTURE",
        },
        format="json",
    )

    invoice = client.post(
        "/api/invoices/",
        {
            "invoice_type": "CUSTOMER",
            "partner": partner["id"],
            "issued_at": str(timezone.localdate()),
            "tax_xof": "0",
            "items": [
                {
                    "description": "Vente bovin",
                    "quantity": "1",
                    "unit_price_xof": "250000",
                }
            ],
        },
        format="json",
    )
    assert invoice.status_code == status.HTTP_201_CREATED
    assert Decimal(invoice.data["total_xof"]) == Decimal("250000")
    assert Decimal(invoice.data["balance_due_xof"]) == Decimal("250000")

    pay1 = client.post(
        "/api/payments/create/",
        {
            "direction": "INBOUND",
            "method": "MOBILE_MONEY",
            "amount_xof": "100000",
            "paid_at": timezone.now().isoformat(),
            "partner_id": partner["id"],
            "cash_account_id": account["id"],
            "mm_operator": "Orange Money",
            "mm_transaction_ref": "OM-1",
            "allocations": [
                {"invoice_id": invoice.data["id"], "amount_xof": "100000"}
            ],
        },
        format="json",
    )
    assert pay1.status_code == status.HTTP_201_CREATED

    inv = client.get(f"/api/invoices/{invoice.data['id']}/").data
    assert inv["status"] == "PARTIALLY_PAID"
    assert Decimal(inv["amount_paid_xof"]) == Decimal("100000")
    assert Decimal(inv["balance_due_xof"]) == Decimal("150000")

    balance = client.get(f"/api/payments/partners/{partner['id']}/balance/").data
    assert Decimal(balance["receivable_xof"]) == Decimal("150000")

    acc = client.get(f"/api/treasury/accounts/{account['id']}/").data
    assert Decimal(acc["balance_xof"]) == Decimal("200000")


@pytest.mark.django_db
def test_sales_quote_to_order_no_stock_effect_yet(commercial_ctx):
    client = commercial_ctx["manager_client"]
    customer = client.post(
        "/api/partners/",
        {"name": "Acheteur", "partner_type": "CLIENT"},
        format="json",
    ).data
    quote = client.post(
        "/api/sales/quotes/",
        {
            "customer": customer["id"],
            "quoted_at": str(timezone.localdate()),
            "status": "SENT",
            "items": [
                {
                    "description": "Œufs",
                    "quantity": "30",
                    "unit": "plateau",
                    "unit_price_xof": "3000",
                }
            ],
        },
        format="json",
    )
    assert quote.status_code == status.HTTP_201_CREATED
    order = client.post(
        "/api/sales/orders/",
        {
            "customer": customer["id"],
            "quote": quote.data["id"],
            "ordered_at": str(timezone.localdate()),
        },
        format="json",
    )
    assert order.status_code == status.HTTP_201_CREATED
    assert order.data["status"] == "CONFIRMED"
    assert Decimal(order.data["total_xof"]) == Decimal("90000")

    delivery = client.post(
        f"/api/sales/orders/{order.data['id']}/deliver/",
        {"auto_confirm": True},
        format="json",
    )
    assert delivery.status_code == status.HTTP_201_CREATED
    assert delivery.data["status"] == "CONFIRMED"

    refreshed = client.get(f"/api/sales/orders/{order.data['id']}/").data
    assert refreshed["status"] == "DELIVERED"
    assert refreshed["items"][0]["quantity_delivered"] == "30.000"

    invoice = client.post(
        f"/api/sales/orders/{order.data['id']}/create-invoice/",
        {"tax_xof": "0"},
        format="json",
    )
    assert invoice.status_code == status.HTTP_201_CREATED
    assert invoice.data["invoice_type"] == "CUSTOMER"
    assert str(invoice.data["sales_order"]) == str(order.data["id"])
    assert Decimal(invoice.data["total_xof"]) == Decimal("90000")

    duplicate = client.post(
        f"/api/sales/orders/{order.data['id']}/create-invoice/",
        {},
        format="json",
    )
    assert duplicate.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_eggs_product_delivery_decrements_stock(commercial_ctx):
    from apps.eggs.services import ensure_eggs_stock_and_product
    from apps.inventory.services import apply_stock_movement
    from apps.inventory.models import StockMovement

    farm = commercial_ctx["farm"]
    client = commercial_ctx["manager_client"]
    item, product = ensure_eggs_stock_and_product(farm=farm)
    assert product.sale_price_xof == Decimal("100")
    apply_stock_movement(
        farm=farm,
        item=item,
        movement_type=StockMovement.MovementType.IN,
        quantity=Decimal("100"),
        unit_cost_xof=Decimal("50"),
        reason="Collecte test",
        user=commercial_ctx["manager"],
    )
    item.refresh_from_db()
    assert item.quantity_on_hand == Decimal("100")

    customer = client.post(
        "/api/partners/",
        {"name": "Client Œufs", "partner_type": "CLIENT"},
        format="json",
    ).data
    quote = client.post(
        "/api/sales/quotes/",
        {
            "customer": customer["id"],
            "quoted_at": str(timezone.localdate()),
            "status": "SENT",
            "items": [
                {
                    "product": str(product.id),
                    "description": "Œufs",
                    "quantity": "60",
                    "unit": "œuf",
                    "unit_price_xof": "100",
                }
            ],
        },
        format="json",
    )
    assert quote.status_code == status.HTTP_201_CREATED
    order = client.post(
        "/api/sales/orders/",
        {
            "customer": customer["id"],
            "quote": quote.data["id"],
            "ordered_at": str(timezone.localdate()),
        },
        format="json",
    )
    assert order.status_code == status.HTTP_201_CREATED
    delivery = client.post(
        f"/api/sales/orders/{order.data['id']}/deliver/",
        {"auto_confirm": True},
        format="json",
    )
    assert delivery.status_code == status.HTTP_201_CREATED
    item.refresh_from_db()
    assert item.quantity_on_hand == Decimal("40")


@pytest.mark.django_db
def test_animal_sale_delivery_marks_sold(commercial_ctx):
    from apps.livestock.models import Animal
    from apps.species.models import Species
    from apps.species.services import ensure_default_species_and_breeds

    ensure_default_species_and_breeds()
    farm = commercial_ctx["farm"]
    client = commercial_ctx["manager_client"]
    cattle = Species.objects.get(code="CATTLE")
    animal = Animal.objects.create(
        farm=farm,
        internal_id="VENTE-01",
        species=cattle,
        status=Animal.Status.ACTIVE,
    )
    customer = client.post(
        "/api/partners/",
        {"name": "Acheteur bétail", "partner_type": "CLIENT"},
        format="json",
    ).data
    quote = client.post(
        "/api/sales/quotes/",
        {
            "customer": customer["id"],
            "quoted_at": str(timezone.localdate()),
            "status": "SENT",
            "items": [
                {
                    "animal": str(animal.id),
                    "description": "Zébu VENTE-01",
                    "quantity": "1",
                    "unit": "tête",
                    "unit_price_xof": "250000",
                }
            ],
        },
        format="json",
    )
    assert quote.status_code == status.HTTP_201_CREATED
    order = client.post(
        "/api/sales/orders/",
        {
            "customer": customer["id"],
            "quote": quote.data["id"],
            "ordered_at": str(timezone.localdate()),
        },
        format="json",
    )
    assert order.status_code == status.HTTP_201_CREATED
    delivery = client.post(
        f"/api/sales/orders/{order.data['id']}/deliver/",
        {"auto_confirm": True},
        format="json",
    )
    assert delivery.status_code == status.HTTP_201_CREATED
    animal.refresh_from_db()
    assert animal.status == Animal.Status.SOLD


@pytest.mark.django_db
def test_purchase_l2_receive_and_supplier_invoice(commercial_ctx):
    """Demande → approve → commande → réception → facture fournisseur."""
    emp = commercial_ctx["employee_client"]
    mgr = commercial_ctx["manager_client"]

    supplier = mgr.post(
        "/api/partners/",
        {"name": "Fournisseur L2", "partner_type": "SUPPLIER"},
        format="json",
    )
    assert supplier.status_code == status.HTTP_201_CREATED

    pr = emp.post(
        "/api/purchasing/requests/",
        {
            "category": "FEED",
            "supplier": supplier.data["id"],
            "items": [
                {
                    "description": "Son de blé",
                    "quantity": "50",
                    "unit": "kg",
                    "unit_price_xof": "150",
                }
            ],
        },
        format="json",
    )
    assert pr.status_code == status.HTTP_201_CREATED
    emp.post(f"/api/purchasing/requests/{pr.data['id']}/submit/")
    mgr.post(f"/api/purchasing/requests/{pr.data['id']}/approve/")

    order = mgr.post(f"/api/purchasing/requests/{pr.data['id']}/create-order/")
    assert order.status_code == status.HTTP_201_CREATED
    order_id = order.data["id"]
    assert order.data["items"][0]["quantity_received"] == "0.000"

    filtered = mgr.get(
        "/api/purchasing/orders/",
        {"purchase_request": pr.data["id"]},
    )
    assert filtered.status_code == status.HTTP_200_OK
    assert filtered.data["count"] == 1

    receipt = mgr.post(f"/api/purchasing/orders/{order_id}/receive/", {}, format="json")
    assert receipt.status_code == status.HTTP_201_CREATED
    assert receipt.data["status"] == "VALIDATED"

    refreshed = mgr.get(f"/api/purchasing/orders/{order_id}/")
    assert refreshed.data["status"] == "RECEIVED"
    assert refreshed.data["items"][0]["quantity_received"] == "50.000"

    invoice = mgr.post(
        f"/api/purchasing/orders/{order_id}/create-invoice/",
        {"tax_xof": "0"},
        format="json",
    )
    assert invoice.status_code == status.HTTP_201_CREATED
    assert invoice.data["invoice_type"] == "SUPPLIER"
    assert str(invoice.data["purchase_order"]) == str(order_id)
    assert Decimal(invoice.data["total_xof"]) == Decimal("7500")

    duplicate = mgr.post(
        f"/api/purchasing/orders/{order_id}/create-invoice/",
        {},
        format="json",
    )
    assert duplicate.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_supplier_invoice_payment_manager_only(commercial_ctx):
    """Décaissement fournisseur: gérant uniquement, maj solde + trésorerie."""
    emp = commercial_ctx["employee_client"]
    mgr = commercial_ctx["manager_client"]

    supplier = mgr.post(
        "/api/partners/",
        {"name": "Fournisseur Pay", "partner_type": "SUPPLIER"},
        format="json",
    ).data
    account = mgr.post(
        "/api/treasury/accounts/",
        {"code": "CAISSE-P", "name": "Caisse pay", "account_type": "CASH"},
        format="json",
    ).data
    mgr.post(
        "/api/treasury/movements/",
        {
            "account_id": account["id"],
            "tx_type": "IN",
            "amount_xof": "50000",
            "category": "OUVERTURE",
        },
        format="json",
    )

    invoice = mgr.post(
        "/api/invoices/",
        {
            "invoice_type": "SUPPLIER",
            "partner": supplier["id"],
            "issued_at": str(timezone.localdate()),
            "tax_xof": "0",
            "items": [
                {
                    "description": "Aliment",
                    "quantity": "1",
                    "unit_price_xof": "20000",
                }
            ],
        },
        format="json",
    )
    assert invoice.status_code == status.HTTP_201_CREATED
    inv_id = invoice.data["id"]

    denied = emp.post(
        f"/api/payments/invoices/{inv_id}/pay/",
        {
            "amount_xof": "5000",
            "method": "CASH",
            "cash_account_id": account["id"],
        },
        format="json",
    )
    assert denied.status_code == status.HTTP_403_FORBIDDEN

    partial = mgr.post(
        f"/api/payments/invoices/{inv_id}/pay/",
        {
            "amount_xof": "5000",
            "method": "CASH",
            "cash_account_id": account["id"],
        },
        format="json",
    )
    assert partial.status_code == status.HTTP_201_CREATED
    assert partial.data["direction"] == "OUTBOUND"

    inv = mgr.get(f"/api/invoices/{inv_id}/").data
    assert inv["status"] == "PARTIALLY_PAID"
    assert Decimal(inv["balance_due_xof"]) == Decimal("15000")

    rest = mgr.post(
        f"/api/payments/invoices/{inv_id}/pay/",
        {
            "amount_xof": "15000",
            "method": "MOBILE_MONEY",
            "cash_account_id": account["id"],
            "mm_operator": "Orange Money",
            "mm_transaction_ref": "OM-SUP-1",
        },
        format="json",
    )
    assert rest.status_code == status.HTTP_201_CREATED
    inv2 = mgr.get(f"/api/invoices/{inv_id}/").data
    assert inv2["status"] == "PAID"
    assert Decimal(inv2["balance_due_xof"]) == Decimal("0")

    acc = mgr.get(f"/api/treasury/accounts/{account['id']}/").data
    assert Decimal(acc["balance_xof"]) == Decimal("30000")
