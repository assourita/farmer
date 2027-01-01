"""Contrôle des droits par rôle au niveau HTTP (vues en ligne + synchronisation)."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.test import APIClient

from apps.batches.models import AnimalBatch
from apps.employees.models import Employee
from apps.farms.models import Farm, FarmMembership
from apps.inventory.models import InventoryItem
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.permissions.models import Role
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import set_membership_roles
from apps.permissions.tests.legacy import provision_all_roles
from apps.purchasing.models import PurchaseRequest
from apps.species.models import Species
from apps.species.services import ensure_default_species_and_breeds
from apps.synchronization.models import SyncOperation
from apps.tasks.models import Task
from apps.treasury.models import CashAccount, FinancialTransaction

User = get_user_model()

OWNER, ADMIN, MANAGER, COURIER, LIVESTOCK, VET, STORE, ACCOUNTANT, SALES, EMPLOYEE = (
    "OWNER",
    "ADMIN",
    "FARM_MANAGER",
    "COURIER",
    "LIVESTOCK_MANAGER",
    "VET",
    "STOREKEEPER",
    "ACCOUNTANT",
    "SALES",
    "EMPLOYEE",
)
ALL = {OWNER, ADMIN, MANAGER, COURIER, LIVESTOCK, VET, STORE, ACCOUNTANT, SALES, EMPLOYEE}
# Rôles de gestion (le coursier ne voit que ses livraisons) ; les autres existent encore dans les bases mais ne
# doivent plus rien ouvrir, même s'ils portent des permissions.
BOTH = {OWNER, MANAGER}


@pytest.fixture
def ctx(db):
    farm = Farm.objects.create(name="Ferme Droits", slug="ferme-droits")
    roles = provision_all_roles(farm)
    ensure_default_species_and_breeds()
    poultry = Species.objects.get(code="POULTRY")
    users, clients = {}, {}
    for code in sorted(ALL):
        user = User.objects.create(username=f"u_{code.lower()}")
        membership = FarmMembership.objects.create(
            farm=farm, user=user, role=roles[code], is_active=True
        )
        set_membership_roles(membership=membership, role_objs=[roles[code]])
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_FARM_ID=str(farm.id))
        users[code], clients[code] = user, client
    return {
        "farm": farm,
        "users": users,
        "clients": clients,
        "poultry": poultry,
        "animal": Animal.objects.create(
            farm=farm, internal_id="A-1", species=poultry, status="ACTIVE"
        ),
        "batch": AnimalBatch.objects.create(
            farm=farm,
            code="L-1",
            name="Lot",
            species=poultry,
            formed_at=date.today(),
            initial_count=100,
            current_count=100,
        ),
        "feed": InventoryItem.objects.create(
            farm=farm,
            code="F-1",
            name="Maïs",
            category=InventoryItem.Category.FEED,
            unit="kg",
            quantity_on_hand=Decimal("100"),
        ),
        "cash": CashAccount.objects.create(
            farm=farm, name="Caisse", balance_xof=Decimal("1000")
        ),
        "supplier": BusinessPartner.objects.create(
            farm=farm, name="Fournisseur", partner_type="SUPPLIER"
        ),
        "customer": BusinessPartner.objects.create(
            farm=farm, name="Client", partner_type="CLIENT"
        ),
    }


def _allowed(ctx, method, url, payload=None):
    """Rôles qui passent le contrôle d'accès (ni 403, ni « aucune ferme active »)."""
    return {
        code
        for code, client in ctx["clients"].items()
        if getattr(client, method)(url, payload or {}, format="json").status_code
        != 403
    }


READ_MATRIX = [
    ("/api/treasury/accounts/", BOTH),
    ("/api/treasury/transactions/", BOTH),
    ("/api/batches/", BOTH),
    ("/api/batches/events/", BOTH),
    ("/api/movements/", BOTH),
    ("/api/eggs/collections/", BOTH),
    ("/api/milk/collections/", BOTH),
    ("/api/milk/kpi/", BOTH),
    ("/api/animals/weights/", BOTH),
    ("/api/partners/", BOTH),
    ("/api/partners/contacts/", BOTH),
    ("/api/catalog/products/", BOTH),
    ("/api/deliveries/", BOTH),
    ("/api/facilities/buildings/", BOTH),
    ("/api/facilities/zones/", BOTH),
    ("/api/facilities/poultry-types/", BOTH),
    # Référentiel commun, sans donnée de ferme : ouvert à tout compte connecté.
    ("/api/species/", ALL),
    ("/api/species/breeds/", {OWNER, MANAGER, COURIER}),
    ("/api/tasks/history/", BOTH),
    ("/api/missions/", {OWNER, MANAGER, COURIER}),
    ("/api/missions/couriers/", BOTH),
    ("/api/missions/summary/", BOTH),
    ("/api/journal/", BOTH),
    ("/api/spending/", BOTH),
    ("/api/farms/settings/", {OWNER}),
    ("/api/farms/members/", {OWNER}),
    ("/api/saas/mine/", {OWNER}),
    ("/api/employees/", BOTH),
    ("/api/invoices/", BOTH),
    ("/api/sales/catalog/", BOTH),
]


@pytest.mark.parametrize("url,expected", READ_MATRIX)
def test_read_access_by_role(ctx, url, expected):
    assert _allowed(ctx, "get", url) == expected


# Corps vide ou id inconnu : un rôle autorisé obtient 400/404, jamais 403.
_ID = uuid.uuid4()
WRITE_MATRIX = [
    ("post", "/api/treasury/accounts/", {MANAGER}),
    ("post", "/api/treasury/movements/", BOTH),
    ("post", "/api/treasury/transfer/", {MANAGER}),
    ("patch", f"/api/treasury/accounts/{_ID}/", {MANAGER}),
    ("put", f"/api/treasury/accounts/{_ID}/", {MANAGER}),
    ("post", "/api/batches/", {MANAGER}),
    ("patch", f"/api/batches/{_ID}/", {MANAGER}),
    ("post", f"/api/batches/{_ID}/close/", {MANAGER}),
    ("post", "/api/batches/events/create/", {MANAGER}),
    ("post", "/api/movements/", {MANAGER}),
    ("post", "/api/eggs/collections/", {MANAGER}),
    ("post", "/api/milk/collections/", {MANAGER}),
    ("post", "/api/animals/weights/", {MANAGER}),
    ("post", "/api/partners/", {MANAGER}),
    ("patch", f"/api/partners/{_ID}/", {MANAGER}),
    ("post", "/api/partners/contacts/", {MANAGER}),
    ("post", "/api/catalog/categories/", BOTH),
    ("post", "/api/catalog/products/", BOTH),
    ("patch", f"/api/catalog/products/{_ID}/", BOTH),
    ("post", "/api/deliveries/", {MANAGER}),
    ("post", f"/api/deliveries/{_ID}/confirm/", {MANAGER}),
    ("post", "/api/facilities/zones/", BOTH),
    ("post", "/api/facilities/poultry-types/", BOTH),
    ("post", "/api/facilities/buildings/", BOTH),
    ("put", f"/api/facilities/enclosures/{_ID}/", BOTH),
    ("post", "/api/species/breeds/", BOTH),
    ("patch", f"/api/species/breeds/{_ID}/", BOTH),
    ("post", "/api/species/seed/", BOTH),
    ("post", f"/api/sales/orders/{_ID}/deliver/", {MANAGER}),
    (
        "post",
        f"/api/sales/orders/{_ID}/create-invoice/",
        {MANAGER},
    ),
    ("get", f"/api/sales/orders/{_ID}/", BOTH),
    ("get", f"/api/sales/quotes/{_ID}/", BOTH),
    ("post", f"/api/purchasing/requests/{_ID}/create-order/", BOTH),
    # Seul le propriétaire approuve une dépense, un achat ou un paiement.
    ("post", f"/api/purchasing/requests/{_ID}/approve/", {OWNER}),
    ("post", f"/api/purchasing/requests/{_ID}/reject/", {OWNER}),
    ("post", f"/api/payments/invoices/{_ID}/authorize/", {OWNER}),
    ("post", f"/api/spending/{_ID}/approve/", {OWNER}),
    ("post", f"/api/spending/{_ID}/reject/", {OWNER}),
    ("post", f"/api/spending/{_ID}/cancel/", {MANAGER}),
    ("post", "/api/missions/", {MANAGER}),
    ("post", f"/api/missions/{_ID}/pickup/", {COURIER}),
    ("post", f"/api/missions/{_ID}/deliver/", {COURIER}),
    ("post", f"/api/missions/{_ID}/incident/", {COURIER}),
    ("post", f"/api/missions/{_ID}/close/", {MANAGER}),
    ("post", f"/api/missions/{_ID}/cancel/", {MANAGER}),
    ("post", "/api/journal/", {MANAGER}),
    ("post", f"/api/journal/{_ID}/check/", {MANAGER}),
    ("patch", "/api/farms/settings/", {OWNER}),
    ("post", "/api/farms/members/", {OWNER}),
    ("post", "/api/saas/mine/", {OWNER}),
    (
        "get",
        f"/api/payments/partners/{_ID}/balance/",
        BOTH,
    ),
    ("patch", f"/api/tasks/{_ID}/", {MANAGER}),
]


@pytest.mark.parametrize("method,url,expected", WRITE_MATRIX)
def test_write_access_by_role(ctx, method, url, expected):
    assert _allowed(ctx, method, url) == expected


def _move(ctx, code, tx_type):
    return ctx["clients"][code].post(
        "/api/treasury/movements/",
        {
            "account_id": str(ctx["cash"].id),
            "tx_type": tx_type,
            "amount_xof": "100",
            "reference": "Réparation",
        },
        format="json",
    )


def _balance(ctx):
    ctx["cash"].refresh_from_db()
    return ctx["cash"].balance_xof


def test_manager_prepares_and_owner_approves_an_expense(ctx):
    assert _move(ctx, COURIER, "OUT").status_code == 403
    prepared = _move(ctx, MANAGER, "OUT")
    assert prepared.status_code == 202
    assert prepared.data["pending_approval"] is True
    # Rien ne sort de la caisse avant l'accord du propriétaire.
    assert _balance(ctx) == Decimal("1000")
    assert not FinancialTransaction.objects.exists()

    url = f"/api/spending/{prepared.data['spending_request']['id']}/approve/"
    assert ctx["clients"][MANAGER].post(url).status_code == 403
    assert ctx["clients"][OWNER].post(url).status_code == 200
    assert _balance(ctx) == Decimal("900")
    # Un second appui n'enlève pas l'argent deux fois.
    assert ctx["clients"][OWNER].post(url).status_code == 400
    assert _balance(ctx) == Decimal("900")


def test_refused_or_too_large_expense_moves_nothing(ctx):
    first = _move(ctx, MANAGER, "OUT").data["spending_request"]["id"]
    refused = ctx["clients"][OWNER].post(
        f"/api/spending/{first}/reject/", {"note": "Trop cher"}, format="json"
    )
    assert refused.data["status"] == "REJECTED"
    assert refused.data["decision_note"] == "Trop cher"

    second = _move(ctx, MANAGER, "OUT").data["spending_request"]["id"]
    CashAccount.objects.filter(pk=ctx["cash"].pk).update(balance_xof=50)
    res = ctx["clients"][OWNER].post(f"/api/spending/{second}/approve/")
    assert res.status_code == 400 and "insuffisant" in res.data["detail"]
    assert _balance(ctx) == Decimal("50")


def test_owner_pays_directly_and_manager_records_income(ctx):
    assert _move(ctx, OWNER, "OUT").status_code == 201
    assert _move(ctx, MANAGER, "IN").status_code == 201
    assert _balance(ctx) == Decimal("1000")


def test_uninvoiced_outbound_payment_is_owner_only(ctx):
    payload = {
        "direction": "OUTBOUND",
        "method": "CASH",
        "amount_xof": "100",
        "paid_at": "2026-12-17T10:00:00Z",
        "cash_account_id": str(ctx["cash"].id),
    }
    url = "/api/payments/create/"
    denied = ctx["clients"][MANAGER].post(url, payload, format="json")
    assert denied.status_code == 403
    allowed = ctx["clients"][OWNER].post(url, payload, format="json")
    assert allowed.status_code == 201


def test_suspended_farm_is_read_only(ctx):
    Farm.objects.filter(pk=ctx["farm"].pk).update(status=Farm.Status.SUSPENDED)
    assert ctx["clients"][MANAGER].get("/api/batches/").status_code == 200
    blocked = _move(ctx, MANAGER, "IN")
    assert blocked.status_code == 403 and "abonnement" in blocked.data["detail"]
    # Le propriétaire peut toujours renouveler.
    assert ctx["clients"][OWNER].get("/api/saas/mine/").status_code == 200
    assert ctx["clients"][OWNER].post("/api/saas/mine/").status_code == 400


# ─── Tâches : propriété ────────────────────────────────────────────────


def _task(ctx, **kwargs):
    return Task.objects.create(farm=ctx["farm"], title="T", **kwargs)


def _set_status(ctx, code, task):
    return (
        ctx["clients"][code]
        .post(f"/api/tasks/{task.id}/status/", {"status": "COMPLETED"}, format="json")
        .status_code
    )


def test_task_status_is_for_the_manager(ctx):
    worker = Employee.objects.create(farm=ctx["farm"], first_name="Ouv", last_name="A")
    assert _set_status(ctx, MANAGER, _task(ctx, assigned_employee=worker)) == 200
    assert _set_status(ctx, MANAGER, _task(ctx)) == 200
    assert _set_status(ctx, OWNER, _task(ctx)) == 403
    # Un ancien compte ne touche plus même la tâche qui lui était assignée.
    assert _set_status(ctx, VET, _task(ctx, assigned_user=ctx["users"][VET])) == 403


# ─── Synchronisation ───────────────────────────────────────────────────


def _push(ctx, code, operation_type, payload):
    response = ctx["clients"][code].post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": operation_type,
                    "payload": payload,
                }
            ]
        },
        format="json",
    )
    assert response.status_code == 200
    return response.data["results"][0]


SYNC_MATRIX = [
    ("CREATE_TASK", {MANAGER}),
    ("CREATE_ANIMAL_OBSERVATION", {MANAGER}),
    ("CREATE_HEALTH_RECORD", {MANAGER}),
    (
        "CREATE_PURCHASE_REQUEST_DRAFT",
        {MANAGER},
    ),
    ("CREATE_EGG_COLLECTION", {MANAGER}),
    ("CREATE_FEED_CONSUMPTION", {MANAGER}),
    ("CREATE_BATCH_EVENT", {MANAGER}),
    ("CREATE_WEIGHT_RECORD", {MANAGER}),
    ("CREATE_STOCK_MOVEMENT", {MANAGER}),
]


@pytest.mark.parametrize("operation_type,expected", SYNC_MATRIX)
def test_sync_push_by_role(ctx, operation_type, expected):
    payload = {
        "title": "T",
        "observation": "RAS",
        "description": "Besoin",
        "animal_id": str(ctx["animal"].id),
        "batch": str(ctx["batch"].id),
        "item": str(ctx["feed"].id),
        "quantity": "1",
        "weight_kg": "2",
        "event_type": "DEATH",
        "movement_type": "OUT",
    }
    results = {
        code: _push(ctx, code, operation_type, payload) for code in sorted(BOTH)
    }
    synced = {c for c, r in results.items() if r["status"] == "SYNCED"}
    assert synced == expected, results
    for code in BOTH - expected:
        assert results[code]["status"] == "FAILED"
        assert "Permission" in results[code]["error_message"]


def test_sync_pull_is_complete_for_both_roles(ctx):
    _task(ctx)
    PurchaseRequest.objects.create(
        farm=ctx["farm"], number="DA-1", requested_by=ctx["users"][MANAGER]
    )
    for code in BOTH:
        data = ctx["clients"][code].get("/api/sync/pull/").data
        for section in ("animals", "tasks", "batches", "inventory_items", "purchase_requests"):
            assert data[section], (code, section)


def test_courier_syncs_nothing_from_the_farm(ctx):
    _task(ctx)
    data = ctx["clients"][COURIER].get("/api/sync/pull/").data
    for section in (
        "animals", "tasks", "batches", "inventory_items", "feed_items", "purchase_requests",
    ):
        assert data[section] == [], section
    assert ctx["clients"][COURIER].get("/api/support/notifications/").data["results"] == []


def test_retired_roles_no_longer_see_the_farm(ctx):
    for code in ALL - BOTH - {COURIER}:
        client = ctx["clients"][code]
        mine = client.get("/api/farms/mine/").data
        assert (mine["results"] if isinstance(mine, dict) else mine) == [], code
        assert client.get("/api/farms/active/").status_code == 404, code
        assert client.get("/api/sync/pull/").status_code in (403, 404), code


# ─── Garde-fou ─────────────────────────────────────────────────────────

# Vues volontairement sans permission de rôle (contrôle propre ou hors ferme).
VIEWS_WITHOUT_ROLE_CHECK = {
    # Page publique de vérification par QR (jeton signé, lecture seule).
    "apps.traceability.public.PublicVerifyView",
    "apps.farms.views.MyFarmsView",
    "apps.farms.views.FarmOnboardView",
    "apps.farms.views.FarmCreateView",
    "apps.farms.views.FarmDetailView",
    "apps.farms.views.ActiveFarmView",
    "apps.species.views.SpeciesListView",
    # Limitée aux fermes dont l'utilisateur est propriétaire.
    "apps.reports.views.OwnerConsolidationView",
    # Contrôle par type d'opération / par section.
    "apps.synchronization.views.SyncPushView",
    "apps.synchronization.views.SyncPullView",
    "apps.synchronization.views.SyncOperationsListView",
    # Aucune donnée de ferme : indique seulement si un fournisseur est branché.
    "apps.notifications.views.MessagingStatusView",
    # Liens publics signés (facture envoyée au client, paiement test).
    "apps.notifications.views.SharedInvoicePdfView",
    "apps.payments.online_views.SandboxCheckoutView",
    # Marché public : annonces ouvertes et offres des acheteurs.
    "apps.marketplace.views.PublicListingListView",
    "apps.marketplace.views.PublicListingDetailView",
    "apps.marketplace.views.PublicOfferCreateView",
}
# Comptes et offre SaaS : permissions propres, hors rôles de ferme.
APPS_OUT_OF_SCOPE = ("apps.accounts.", "apps.subscriptions.")


def _view_classes(patterns):
    for pattern in patterns:
        if isinstance(pattern, URLResolver):
            yield from _view_classes(pattern.url_patterns)
        elif isinstance(pattern, URLPattern):
            cls = getattr(pattern.callback, "cls", None) or getattr(
                pattern.callback, "view_class", None
            )
            if cls and cls.__module__.startswith("apps."):
                yield cls


def test_every_farm_view_declares_a_role_permission():
    missing = set()
    for cls in _view_classes(get_resolver().url_patterns):
        name = f"{cls.__module__}.{cls.__name__}"
        if name.startswith(APPS_OUT_OF_SCOPE) or name in VIEWS_WITHOUT_ROLE_CHECK:
            continue
        declared = any(
            getattr(cls, attr, None)
            for attr in (
                "permission_map",
                "required_permissions",
                "required_any_permissions",
            )
        )
        if HasFarmPermission not in cls.permission_classes or not declared:
            missing.add(name)
    assert not missing, f"Vues sans contrôle de rôle : {sorted(missing)}"
