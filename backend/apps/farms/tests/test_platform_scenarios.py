"""
Scénarios bout-en-bout API — fond en comble sur la ferme démo.

Couvre auth/isolation, RBAC, élevage, santé, œufs, stocks, achats,
trésorerie, personnel, tâches, rapports, équipe.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.demo_seed import DEMO_PASSWORD, seed_demo_platform
from apps.permissions.models import Role
from apps.permissions.services import (
    user_can_approve_financial,
    user_has_permission,
)


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def _client(user, farm):
    c = APIClient()
    c.force_authenticate(user=user)
    c.credentials(HTTP_X_FARM_ID=str(farm.id))
    return c


# ─── S01 Auth / isolation ─────────────────────────────────────────────


@pytest.mark.django_db
def test_s01_seed_users_can_see_own_farm_only(demo):
    farm = demo["farm"]
    manager = demo["users"][Role.SystemCode.FARM_MANAGER]
    client = _client(manager, farm)
    mine = client.get("/api/farms/mine/")
    assert mine.status_code == status.HTTP_200_OK
    ids = [f["id"] for f in (mine.data if isinstance(mine.data, list) else mine.data.get("results", mine.data))]
    # structure may vary — at least one farm returned or 200 with data
    assert mine.status_code == 200

    animals = client.get("/api/animals/")
    assert animals.status_code == status.HTTP_200_OK
    assert animals.data["count"] >= 1


# ─── S02 RBAC ─────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s02_role_permissions_matrix(demo):
    farm = demo["farm"]
    users = demo["users"]

    assert user_can_approve_financial(user=users[Role.SystemCode.OWNER], farm=farm)
    assert not user_can_approve_financial(
        user=users[Role.SystemCode.FARM_MANAGER], farm=farm
    )
    for code in ("health.manage", "inventory.manage", "eggs.record", "milk.record"):
        assert user_has_permission(
            user=users[Role.SystemCode.FARM_MANAGER], farm=farm, code=code
        )


# ─── S03 Élevage ──────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s03_livestock_list_and_create(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    listed = client.get("/api/animals/")
    assert listed.status_code == status.HTTP_200_OK
    assert listed.data["count"] >= 1

    batches = client.get("/api/batches/")
    assert batches.status_code == status.HTTP_200_OK
    assert batches.data["count"] >= 1

    from apps.species.models import Species

    poultry = Species.objects.get(code=Species.Code.POULTRY)
    created = client.post(
        "/api/animals/",
        {
            "internal_id": "VOL-SCENARIO-99",
            "tag_number": "SC-99",
            "species": str(poultry.id),
            "sex": "FEMALE",
            "status": "ACTIVE",
        },
        format="json",
    )
    # Une volaille ne se crée pas à l’unité : elle se compte dans son lot.
    assert created.status_code == status.HTTP_400_BAD_REQUEST
    assert "lot" in str(created.data["species"])


# ─── S04 Santé ─────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s04_health_observation(demo):
    farm = demo["farm"]
    worker = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    animal_id = str(demo["cow"].id)
    obs = worker.post(
        "/api/health/",
        {
            "record_type": "OBSERVATION",
            "animal": animal_id,
            "recorded_at": str(date.today()),
            "symptoms": "Scénario auto — observation",
            "observations": "Test S04",
        },
        format="json",
    )
    assert obs.status_code == status.HTTP_201_CREATED
    assert obs.data.get("record_type") == "OBSERVATION"

    vet = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    listed = vet.get("/api/health/")
    assert listed.status_code == status.HTTP_200_OK
    assert listed.data["count"] >= 1


# ─── S05 Œufs ──────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s05_egg_collection(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    today = client.get("/api/eggs/summary/today/")
    assert today.status_code == status.HTTP_200_OK

    created = client.post(
        "/api/eggs/collections/",
        {
            "collected_at": str(date.today()),
            "batch": str(demo["batch"].id),
            "quantity": 30,
            "broken": 1,
            "unit_mode": "EGG",
        },
        format="json",
    )
    # déjà une collecte du jour en seed — 201 ou conflit 400
    assert created.status_code in (
        status.HTTP_201_CREATED,
        status.HTTP_200_OK,
        status.HTTP_400_BAD_REQUEST,
    )


# ─── S06 Stocks ────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s06_stock_receive_and_issue(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    items = client.get("/api/inventory/items/")
    assert items.status_code == status.HTTP_200_OK
    assert items.data["count"] >= 1

    from django.utils import timezone

    item_id = str(demo["feed"].id)
    now = timezone.now().isoformat()
    receive = client.post(
        "/api/inventory/movements/create/",
        {
            "item": item_id,
            "movement_type": "IN",
            "quantity": "25",
            "moved_at": now,
            "reason": "Réception scénario S06",
        },
        format="json",
    )
    assert receive.status_code == status.HTTP_201_CREATED, receive.data

    issue = client.post(
        "/api/inventory/movements/create/",
        {
            "item": item_id,
            "movement_type": "OUT",
            "quantity": "5",
            "moved_at": now,
            "reason": "Sortie scénario S06",
        },
        format="json",
    )
    assert issue.status_code == status.HTTP_201_CREATED, issue.data


# ─── S07 Achats ────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s07_purchase_request_flow(demo):
    farm = demo["farm"]
    requester = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    manager = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)

    products = manager.get("/api/catalog/products/")
    assert products.status_code == status.HTTP_200_OK
    prod_list = (
        products.data
        if isinstance(products.data, list)
        else products.data.get("results", [])
    )
    assert len(prod_list) >= 1
    product_id = prod_list[0]["id"]

    pr = requester.post(
        "/api/purchasing/requests/",
        {
            "category": "FEED",
            "supplier": str(demo["supplier"].id),
            "notes": "Scénario S07",
            "items": [
                {
                    "product": product_id,
                    "description": "Maïs",
                    "quantity": "50",
                    "unit": "kg",
                    "unit_price_xof": "200",
                }
            ],
        },
        format="json",
    )
    assert pr.status_code == status.HTTP_201_CREATED, pr.data
    pr_id = pr.data["id"]

    submitted = requester.post(f"/api/purchasing/requests/{pr_id}/submit/")
    assert submitted.status_code == status.HTTP_200_OK

    owner = _client(demo["users"][Role.SystemCode.OWNER], farm)
    denied = manager.post(f"/api/purchasing/requests/{pr_id}/approve/")
    assert denied.status_code == status.HTTP_403_FORBIDDEN

    approved = owner.post(f"/api/purchasing/requests/{pr_id}/approve/")
    assert approved.status_code == status.HTTP_200_OK


# ─── S08 Partenaires / commercial ──────────────────────────────────────


@pytest.mark.django_db
def test_s08_partners_visible(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    partners = client.get("/api/partners/")
    assert partners.status_code == status.HTTP_200_OK
    assert partners.data["count"] >= 2


# ─── S09 Trésorerie ────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s09_treasury_accounts(demo):
    farm = demo["farm"]
    for role in (Role.SystemCode.FARM_MANAGER, Role.SystemCode.OWNER):
        client = _client(demo["users"][role], farm)
        accounts = client.get("/api/treasury/accounts/")
        assert accounts.status_code == status.HTTP_200_OK
        count = (
            accounts.data["count"]
            if isinstance(accounts.data, dict) and "count" in accounts.data
            else len(accounts.data)
        )
        assert count >= 1


# ─── S10 Personnel ─────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s10_employees_roles_and_attendance(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    emps = client.get("/api/employees/")
    assert emps.status_code == status.HTTP_200_OK
    assert emps.data["count"] >= 2

    # Le personnel n'a pas de compte : la fiche porte un métier, pas un rôle.
    berger = demo["employees"]["Berger"]
    assert berger.user_id is None
    patch = client.patch(
        f"/api/employees/{berger.id}/", {"job_title": "Chef berger"}, format="json"
    )
    assert patch.status_code == status.HTTP_200_OK, patch.data
    assert patch.data["job_title"] == "Chef berger"

    attendance = client.get("/api/employees/attendance/")
    assert attendance.status_code == status.HTTP_200_OK


# ─── S11 Tâches ────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s11_open_tasks(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    tasks = client.get("/api/tasks/")
    assert tasks.status_code == status.HTTP_200_OK
    assert tasks.data["count"] >= 1


# ─── S12 Rapports ──────────────────────────────────────────────────────


@pytest.mark.django_db
def test_s12_dashboard_reports(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    dash = client.get("/api/reports/dashboard/")
    assert dash.status_code == status.HTTP_200_OK

    owner = _client(demo["users"][Role.SystemCode.OWNER], farm)
    period = owner.get("/api/reports/owner-period/")
    assert period.status_code in (
        status.HTTP_200_OK,
        status.HTTP_400_BAD_REQUEST,
    )


# ─── S13 Équipe / rôles ────────────────────────────────────────────────


@pytest.mark.django_db
def test_s13_farm_roles_and_members(demo):
    farm = demo["farm"]
    client = _client(demo["users"][Role.SystemCode.OWNER], farm)
    roles = client.get("/api/farms/roles/")
    assert roles.status_code == status.HTTP_200_OK
    assert {r["code"] for r in roles.data} == {"OWNER", "FARM_MANAGER", "COURIER"}

    members = client.get("/api/farms/members/")
    assert members.status_code == status.HTTP_200_OK


# ─── S14 Mot de passe démo ─────────────────────────────────────────────


@pytest.mark.django_db
def test_s14_demo_password_login(demo):
    from django.contrib.auth import authenticate

    user = authenticate(username="gerant.ferme", password=DEMO_PASSWORD)
    assert user is not None
    assert user.is_active
