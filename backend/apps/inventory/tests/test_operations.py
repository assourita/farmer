from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.inventory.models import InventoryItem
from apps.species.services import ensure_default_species_and_breeds
from apps.tasks.models import Task, TaskStatusHistory

User = get_user_model()


@pytest.fixture
def farm_client(db):
    user = User.objects.create_user(username="ops_user", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Ops", slug="ferme-ops")
    add_owner_as_manager(farm=farm, user=user)
    ensure_default_species_and_breeds()
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {"client": client, "user": user, "farm": farm}


@pytest.mark.django_db
def test_facilities_hierarchy(farm_client):
    client = farm_client["client"]
    zone = client.post(
        "/api/facilities/zones/",
        {"code": "Z1", "name": "Zone Nord"},
        format="json",
    )
    assert zone.status_code == status.HTTP_201_CREATED
    building = client.post(
        "/api/facilities/buildings/",
        {
            "code": "B1",
            "name": "Poulailler A",
            "building_type": "POULTRY_HOUSE",
            "zone": zone.data["id"],
            "capacity": 500,
        },
        format="json",
    )
    assert building.status_code == status.HTTP_201_CREATED
    enclosure = client.post(
        "/api/facilities/enclosures/",
        {
            "code": "E1",
            "name": "Enclos 1",
            "building": building.data["id"],
            "capacity": 100,
            "current_occupancy": 40,
        },
        format="json",
    )
    assert enclosure.status_code == status.HTTP_201_CREATED


@pytest.mark.django_db
def test_stock_only_via_movements(farm_client):
    client = farm_client["client"]
    item = client.post(
        "/api/inventory/items/",
        {
            "code": "ALIM-01",
            "name": "Maïs",
            "category": "FEED",
            "unit": "kg",
            "alert_threshold": "50",
        },
        format="json",
    )
    assert item.status_code == status.HTTP_201_CREATED
    assert Decimal(item.data["quantity_on_hand"]) == Decimal("0")

    # Direct quantity update must be ignored (read_only)
    patched = client.patch(
        f"/api/inventory/items/{item.data['id']}/",
        {"quantity_on_hand": "999"},
        format="json",
    )
    assert patched.status_code == status.HTTP_200_OK
    assert Decimal(patched.data["quantity_on_hand"]) == Decimal("0")

    entry = client.post(
        "/api/inventory/movements/create/",
        {
            "item": item.data["id"],
            "movement_type": "IN",
            "quantity": "200",
            "moved_at": timezone.now().isoformat(),
            "unit_cost_xof": "150",
        },
        format="json",
    )
    assert entry.status_code == status.HTTP_201_CREATED
    assert Decimal(entry.data["quantity_after"]) == Decimal("200")
    # PMP initial = coût entrée
    detail_after_in = client.get(f"/api/inventory/items/{item.data['id']}/")
    assert Decimal(detail_after_in.data["indicative_purchase_price"]) == Decimal("150")

    exit_resp = client.post(
        "/api/inventory/movements/create/",
        {
            "item": item.data["id"],
            "movement_type": "OUT",
            "quantity": "30",
            "moved_at": timezone.now().isoformat(),
        },
        format="json",
    )
    assert exit_resp.status_code == status.HTTP_201_CREATED
    assert Decimal(exit_resp.data["quantity_after"]) == Decimal("170")
    # OUT hérite du PMP
    assert Decimal(exit_resp.data["unit_cost_xof"]) == Decimal("150")

    detail = client.get(f"/api/inventory/items/{item.data['id']}/")
    assert Decimal(detail.data["quantity_on_hand"]) == Decimal("170")
    history = client.get(
        "/api/inventory/movements/",
        {"item": item.data["id"]},
    )
    assert history.status_code == status.HTTP_200_OK
    assert history.data["count"] == 2
    assert history.data["results"][0]["item_code"] == "ALIM-01"


@pytest.mark.django_db
def test_low_stock_alert(farm_client):
    client = farm_client["client"]
    created = client.post(
        "/api/inventory/items/",
        {
            "code": "MED-01",
            "name": "Antibiotique",
            "category": "MEDICINE",
            "unit": "flacon",
            "alert_threshold": "10",
        },
        format="json",
    )
    client.post(
        "/api/inventory/movements/create/",
        {
            "item": created.data["id"],
            "movement_type": "IN",
            "quantity": "8",
            "moved_at": timezone.now().isoformat(),
        },
        format="json",
    )
    low = client.get("/api/inventory/low-stock/")
    assert low.status_code == status.HTTP_200_OK
    assert any(row["code"] == "MED-01" for row in low.data["results"])


@pytest.mark.django_db
def test_employee_and_task_status_history(farm_client):
    client = farm_client["client"]
    employee = client.post(
        "/api/employees/",
        {
            "first_name": "Moussa",
            "last_name": "Diallo",
            "job_title": "Soigneur",
            "phone": "70000000",
        },
        format="json",
    )
    assert employee.status_code == status.HTTP_201_CREATED

    task = client.post(
        "/api/tasks/",
        {
            "title": "Nourrir les volailles",
            "priority": "HIGH",
            "assigned_employee": employee.data["id"],
            "due_at": (timezone.now() + timedelta(days=1)).isoformat(),
        },
        format="json",
    )
    assert task.status_code == status.HTTP_201_CREATED
    assert task.data["assigned_employee_name"] == "Diallo Moussa"

    filtered = client.get("/api/tasks/", {"status": "TODO"})
    assert filtered.status_code == status.HTTP_200_OK
    assert any(t["id"] == task.data["id"] for t in filtered.data["results"])

    status_resp = client.post(
        f"/api/tasks/{task.data['id']}/status/",
        {"status": "IN_PROGRESS", "note": "Démarré"},
        format="json",
    )
    assert status_resp.status_code == status.HTTP_200_OK
    assert status_resp.data["status"] == "IN_PROGRESS"

    history = client.get(f"/api/tasks/history/?task={task.data['id']}")
    assert history.status_code == status.HTTP_200_OK
    assert history.data["count"] >= 2
    assert TaskStatusHistory.objects.filter(task_id=task.data["id"]).count() >= 2


@pytest.mark.django_db
def test_task_auto_overdue(farm_client):
    client = farm_client["client"]
    farm = farm_client["farm"]
    task = Task.objects.create(
        farm=farm,
        title="Tâche en retard",
        status=Task.Status.TODO,
        due_at=timezone.now() - timedelta(hours=2),
    )
    listed = client.get("/api/tasks/")
    assert listed.status_code == status.HTTP_200_OK
    task.refresh_from_db()
    assert task.status == Task.Status.OVERDUE


@pytest.mark.django_db
def test_pmp_weighted_average_on_second_in(farm_client):
    client = farm_client["client"]
    item = client.post(
        "/api/inventory/items/",
        {
            "code": "ALIM-PMP",
            "name": "Sorgho",
            "category": "FEED",
            "unit": "kg",
            "alert_threshold": "5",
        },
        format="json",
    )
    client.post(
        "/api/inventory/movements/create/",
        {
            "item": item.data["id"],
            "movement_type": "IN",
            "quantity": "100",
            "unit_cost_xof": "200",
            "moved_at": timezone.now().isoformat(),
        },
        format="json",
    )
    client.post(
        "/api/inventory/movements/create/",
        {
            "item": item.data["id"],
            "movement_type": "IN",
            "quantity": "100",
            "unit_cost_xof": "300",
            "moved_at": timezone.now().isoformat(),
        },
        format="json",
    )
    detail = client.get(f"/api/inventory/items/{item.data['id']}/")
    # (100*200 + 100*300) / 200 = 250
    assert Decimal(detail.data["indicative_purchase_price"]) == Decimal("250")
    assert Decimal(detail.data["quantity_on_hand"]) == Decimal("200")


@pytest.mark.django_db
def test_physical_inventory_sets_counted_qty(farm_client):
    client = farm_client["client"]
    item = InventoryItem.objects.create(
        farm=farm_client["farm"],
        code="INV-01",
        name="Sel",
        category="FEED",
        quantity_on_hand=Decimal("40"),
        indicative_purchase_price=Decimal("100"),
    )
    response = client.post(
        "/api/inventory/physical-inventory/",
        {
            "item": str(item.id),
            "counted_quantity": "35",
            "notes": "Comptage magasin",
        },
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED
    assert response.data["movement_type"] == "INVENTORY"
    assert Decimal(response.data["quantity_after"]) == Decimal("35")
    assert Decimal(response.data["quantity_delta"]) == Decimal("-5")
    item.refresh_from_db()
    assert item.quantity_on_hand == Decimal("35")


@pytest.mark.django_db
def test_insufficient_stock_blocked(farm_client):
    client = farm_client["client"]
    item = InventoryItem.objects.create(
        farm=farm_client["farm"],
        code="EQ-01",
        name="Seau",
        category="EQUIPMENT",
        quantity_on_hand=Decimal("2"),
    )
    response = client.post(
        "/api/inventory/movements/create/",
        {
            "item": str(item.id),
            "movement_type": "OUT",
            "quantity": "5",
            "moved_at": timezone.now().isoformat(),
        },
        format="json",
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
