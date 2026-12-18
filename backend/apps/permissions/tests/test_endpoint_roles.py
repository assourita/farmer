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
from apps.permissions.services import provision_farm_roles, set_membership_roles
from apps.purchasing.models import PurchaseRequest
from apps.species.models import Species
from apps.species.services import ensure_default_species_and_breeds
from apps.synchronization.models import SyncOperation
from apps.tasks.models import Task
from apps.treasury.models import CashAccount, FinancialTransaction

User = get_user_model()

OWNER, ADMIN, MANAGER, LIVESTOCK, VET, STORE, ACCOUNTANT, SALES, EMPLOYEE = (
    "OWNER",
    "ADMIN",
    "FARM_MANAGER",
    "LIVESTOCK_MANAGER",
    "VET",
    "STOREKEEPER",
    "ACCOUNTANT",
    "SALES",
    "EMPLOYEE",
)
ALL = {OWNER, ADMIN, MANAGER, LIVESTOCK, VET, STORE, ACCOUNTANT, SALES, EMPLOYEE}


@pytest.fixture
def ctx(db):
    farm = Farm.objects.create(name="Ferme Droits", slug="ferme-droits")
    roles = provision_farm_roles(farm)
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
    """Rôles pour lesquels l'appel n'est pas refusé (403)."""
    return {
        code
        for code, client in ctx["clients"].items()
        if getattr(client, method)(url, payload or {}, format="json").status_code
        != 403
    }


READ_MATRIX = [
    ("/api/treasury/accounts/", {OWNER, MANAGER, ACCOUNTANT}),
    ("/api/treasury/transactions/", {OWNER, MANAGER, ACCOUNTANT}),
    ("/api/batches/", ALL - {ADMIN, ACCOUNTANT}),
    ("/api/batches/events/", {OWNER, MANAGER, LIVESTOCK}),
    ("/api/movements/", {OWNER, MANAGER, LIVESTOCK, VET, EMPLOYEE}),
    ("/api/animals/weights/", {OWNER, MANAGER, LIVESTOCK, VET, EMPLOYEE}),
    ("/api/partners/", ALL - {VET, EMPLOYEE}),
    ("/api/partners/contacts/", ALL - {VET, EMPLOYEE}),
    ("/api/catalog/products/", ALL - {VET, EMPLOYEE}),
    ("/api/deliveries/", {OWNER, MANAGER, ACCOUNTANT, SALES}),
    ("/api/facilities/buildings/", ALL),
    ("/api/species/", ALL),
    ("/api/species/breeds/", ALL),
    ("/api/tasks/history/", ALL - {ADMIN, ACCOUNTANT}),
]


@pytest.mark.parametrize("url,expected", READ_MATRIX)
def test_read_access_by_role(ctx, url, expected):
    assert _allowed(ctx, "get", url) == expected


# Corps vide ou id inconnu : un rôle autorisé obtient 400/404, jamais 403.
_ID = uuid.uuid4()
WRITE_MATRIX = [
    ("post", "/api/treasury/accounts/", {MANAGER, ACCOUNTANT}),
    ("post", "/api/treasury/movements/", {MANAGER, ACCOUNTANT}),
    ("post", "/api/treasury/transfer/", {MANAGER, ACCOUNTANT}),
    ("patch", f"/api/treasury/accounts/{_ID}/", {MANAGER, ACCOUNTANT}),
    ("put", f"/api/treasury/accounts/{_ID}/", {MANAGER, ACCOUNTANT}),
    ("post", "/api/batches/", {MANAGER, LIVESTOCK}),
    ("patch", f"/api/batches/{_ID}/", {MANAGER, LIVESTOCK}),
    ("post", f"/api/batches/{_ID}/close/", {MANAGER, LIVESTOCK}),
    ("post", "/api/batches/events/create/", {MANAGER, LIVESTOCK}),
    ("post", "/api/movements/", {MANAGER, LIVESTOCK}),
    ("post", "/api/animals/weights/", {MANAGER, LIVESTOCK}),
    ("post", "/api/partners/", {MANAGER, SALES}),
    ("patch", f"/api/partners/{_ID}/", {MANAGER, SALES}),
    ("post", "/api/partners/contacts/", {MANAGER, SALES}),
    ("post", "/api/catalog/categories/", {OWNER, ADMIN, MANAGER}),
    ("post", "/api/catalog/products/", {OWNER, ADMIN, MANAGER}),
    ("patch", f"/api/catalog/products/{_ID}/", {OWNER, ADMIN, MANAGER}),
    ("post", "/api/deliveries/", {MANAGER, SALES}),
    ("post", f"/api/deliveries/{_ID}/confirm/", {MANAGER, SALES}),
    ("post", "/api/facilities/zones/", {OWNER, ADMIN, MANAGER}),
    ("post", "/api/facilities/buildings/", {OWNER, ADMIN, MANAGER}),
    ("put", f"/api/facilities/enclosures/{_ID}/", {OWNER, ADMIN, MANAGER}),
    ("post", "/api/species/breeds/", {OWNER, ADMIN, MANAGER}),
    ("patch", f"/api/species/breeds/{_ID}/", {OWNER, ADMIN, MANAGER}),
    ("post", "/api/species/seed/", {OWNER, ADMIN, MANAGER, LIVESTOCK}),
    ("post", f"/api/sales/orders/{_ID}/deliver/", {MANAGER, SALES}),
    (
        "post",
        f"/api/sales/orders/{_ID}/create-invoice/",
        {MANAGER, SALES, ACCOUNTANT},
    ),
    ("get", f"/api/sales/orders/{_ID}/", {OWNER, MANAGER, ACCOUNTANT, SALES}),
    ("get", f"/api/sales/quotes/{_ID}/", {OWNER, MANAGER, ACCOUNTANT, SALES}),
    ("post", f"/api/purchasing/requests/{_ID}/create-order/", {MANAGER}),
    (
        "get",
        f"/api/payments/partners/{_ID}/balance/",
        {OWNER, MANAGER, ACCOUNTANT, SALES},
    ),
    ("patch", f"/api/tasks/{_ID}/", {MANAGER, LIVESTOCK, VET, STORE, SALES}),
]


@pytest.mark.parametrize("method,url,expected", WRITE_MATRIX)
def test_write_access_by_role(ctx, method, url, expected):
    assert _allowed(ctx, method, url) == expected


def test_employee_cannot_move_money(ctx):
    response = ctx["clients"][EMPLOYEE].post(
        "/api/treasury/movements/",
        {"account_id": str(ctx["cash"].id), "tx_type": "IN", "amount_xof": "1000"},
        format="json",
    )
    assert response.status_code == 403
    ctx["cash"].refresh_from_db()
    assert ctx["cash"].balance_xof == Decimal("1000")
    assert not FinancialTransaction.objects.exists()


def test_manual_outflow_is_manager_only(ctx):
    def move(code, tx_type):
        return (
            ctx["clients"][code]
            .post(
                "/api/treasury/movements/",
                {
                    "account_id": str(ctx["cash"].id),
                    "tx_type": tx_type,
                    "amount_xof": "100",
                },
                format="json",
            )
            .status_code
        )

    assert move(ACCOUNTANT, "OUT") == 403
    ctx["cash"].refresh_from_db()
    assert ctx["cash"].balance_xof == Decimal("1000")
    assert move(ACCOUNTANT, "IN") == 201
    assert move(MANAGER, "OUT") == 201


def test_uninvoiced_outbound_payment_is_manager_only(ctx):
    payload = {
        "direction": "OUTBOUND",
        "method": "CASH",
        "amount_xof": "100",
        "paid_at": "2026-12-17T10:00:00Z",
        "cash_account_id": str(ctx["cash"].id),
    }
    url = "/api/payments/create/"
    denied = ctx["clients"][ACCOUNTANT].post(url, payload, format="json")
    assert denied.status_code == 403
    allowed = ctx["clients"][MANAGER].post(url, payload, format="json")
    assert allowed.status_code == 201


def test_buyer_without_partner_right_sees_suppliers_only(ctx):
    for code, expected in (
        (STORE, {"Fournisseur"}),
        (SALES, {"Fournisseur", "Client"}),
    ):
        data = ctx["clients"][code].get("/api/partners/").data["results"]
        assert {p["name"] for p in data} == expected
    detail = f"/api/partners/{ctx['customer'].id}/"
    assert ctx["clients"][STORE].get(detail).status_code == 404


# ─── Tâches : propriété ────────────────────────────────────────────────


def _task(ctx, **kwargs):
    return Task.objects.create(farm=ctx["farm"], title="T", **kwargs)


def _set_status(ctx, code, task):
    return (
        ctx["clients"][code]
        .post(f"/api/tasks/{task.id}/status/", {"status": "COMPLETED"}, format="json")
        .status_code
    )


def test_task_status_limited_to_own_team_or_unassigned(ctx):
    farm, users = ctx["farm"], ctx["users"]
    boss = Employee.objects.create(
        farm=farm, first_name="Chef", last_name="E", user=users[LIVESTOCK]
    )
    worker = Employee.objects.create(
        farm=farm,
        first_name="Ouv",
        last_name="A",
        user=users[EMPLOYEE],
        reports_to=boss,
    )
    assert _set_status(ctx, EMPLOYEE, _task(ctx, assigned_employee=worker)) == 200
    assert _set_status(ctx, EMPLOYEE, _task(ctx)) == 200
    assert _set_status(ctx, VET, _task(ctx, assigned_user=users[VET])) == 200
    assert _set_status(ctx, LIVESTOCK, _task(ctx, assigned_employee=worker)) == 200
    assert _set_status(ctx, MANAGER, _task(ctx, assigned_user=users[VET])) == 200

    # Tâche d'un autre, hors équipe, ou rôle en lecture seule.
    assert _set_status(ctx, EMPLOYEE, _task(ctx, assigned_user=users[VET])) == 403
    assert _set_status(ctx, STORE, _task(ctx, assigned_employee=worker)) == 403
    assert _set_status(ctx, OWNER, _task(ctx)) == 403


def test_task_patch_respects_team(ctx):
    farm, users = ctx["farm"], ctx["users"]
    Employee.objects.create(
        farm=farm, first_name="Mag", last_name="M", user=users[STORE]
    )
    outsider = Employee.objects.create(farm=farm, first_name="X", last_name="Y")
    client = ctx["clients"][STORE]
    foreign = _task(ctx, assigned_employee=outsider)
    assert (
        client.patch(f"/api/tasks/{foreign.id}/", {"title": "Z"}, format="json")
    ).status_code == 403
    free = _task(ctx)
    assert (
        client.patch(
            f"/api/tasks/{free.id}/",
            {"assigned_employee": str(outsider.id)},
            format="json",
        )
    ).status_code == 400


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
    ("CREATE_TASK", ALL - {OWNER, ADMIN, ACCOUNTANT}),
    ("CREATE_ANIMAL_OBSERVATION", {MANAGER, LIVESTOCK, VET, EMPLOYEE}),
    ("CREATE_HEALTH_RECORD", {MANAGER, LIVESTOCK, VET, EMPLOYEE}),
    (
        "CREATE_PURCHASE_REQUEST_DRAFT",
        {MANAGER, LIVESTOCK, VET, STORE, EMPLOYEE},
    ),
    ("CREATE_EGG_COLLECTION", {MANAGER, LIVESTOCK, EMPLOYEE}),
    ("CREATE_FEED_CONSUMPTION", {MANAGER, LIVESTOCK, STORE, EMPLOYEE}),
    ("CREATE_BATCH_EVENT", {MANAGER, LIVESTOCK}),
    ("CREATE_WEIGHT_RECORD", {MANAGER, LIVESTOCK}),
    ("CREATE_STOCK_MOVEMENT", {MANAGER, STORE}),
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
        code: _push(ctx, code, operation_type, payload) for code in sorted(ALL)
    }
    synced = {c for c, r in results.items() if r["status"] == "SYNCED"}
    assert synced == expected, results
    for code in ALL - expected:
        assert results[code]["status"] == "FAILED"
        assert "Permission" in results[code]["error_message"]


def test_sync_task_status_respects_assignment(ctx):
    task = _task(ctx, assigned_user=ctx["users"][VET])
    payload = {"task_id": str(task.id), "status": "COMPLETED"}
    assert _push(ctx, EMPLOYEE, "UPDATE_TASK_STATUS", payload)["status"] == "FAILED"
    task.refresh_from_db()
    assert task.status == Task.Status.TODO
    assert _push(ctx, VET, "UPDATE_TASK_STATUS", payload)["status"] == "SYNCED"


def test_sync_pull_filters_sections_by_role(ctx):
    _task(ctx)
    PurchaseRequest.objects.create(
        farm=ctx["farm"], number="DA-1", requested_by=ctx["users"][EMPLOYEE]
    )
    sections = (
        "animals",
        "tasks",
        "batches",
        "inventory_items",
        "feed_items",
        "purchase_requests",
    )

    def visible(code):
        data = ctx["clients"][code].get("/api/sync/pull/").data
        return {s for s in sections if data[s]}

    assert visible(MANAGER) == set(sections)
    # L'ouvrier garde les aliments (saisie de consommation), pas le stock complet.
    assert visible(EMPLOYEE) == set(sections) - {"inventory_items"}
    assert visible(ACCOUNTANT) == {"purchase_requests"}
    assert visible(STORE) == set(sections) - {"animals"}


def test_sync_operations_list_is_private_without_audit_right(ctx):
    _push(ctx, EMPLOYEE, "CREATE_TASK", {"title": "T"})
    assert SyncOperation.objects.count() == 1
    url = "/api/sync/operations/"
    assert len(ctx["clients"][EMPLOYEE].get(url).data) == 1
    assert len(ctx["clients"][STORE].get(url).data) == 0
    assert len(ctx["clients"][MANAGER].get(url).data) == 1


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
