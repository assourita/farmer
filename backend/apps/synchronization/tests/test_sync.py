import uuid

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.livestock.models import Animal
from apps.species.services import ensure_default_species_and_breeds
from apps.synchronization.models import SyncOperation

User = get_user_model()


@pytest.fixture
def sync_client(db):
    user = User.objects.create_user(username="mobile_user", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Mobile", slug="ferme-mobile")
    add_owner_as_manager(farm=farm, user=user)
    ensure_default_species_and_breeds()
    from apps.species.models import Species

    cattle = Species.objects.get(code="CATTLE")
    animal = Animal.objects.create(
        farm=farm, internal_id="M-001", species=cattle, status="ACTIVE"
    )
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {"client": client, "farm": farm, "user": user, "animal": animal}


@pytest.mark.django_db
def test_sync_push_idempotent(sync_client):
    client = sync_client["client"]
    op_id = str(uuid.uuid4())
    payload = {
        "operations": [
            {
                "client_operation_id": op_id,
                "operation_type": "CREATE_TASK",
                "payload": {"title": "Contrôle enclos", "priority": "HIGH"},
            }
        ]
    }
    first = client.post("/api/sync/push/", payload, format="json")
    assert first.status_code == status.HTTP_200_OK
    assert first.data["results"][0]["status"] == "SYNCED"

    second = client.post("/api/sync/push/", payload, format="json")
    assert second.status_code == status.HTTP_200_OK
    assert second.data["results"][0]["status"] == "SYNCED"
    assert SyncOperation.objects.filter(client_operation_id=op_id).count() == 1


@pytest.mark.django_db
def test_financial_approval_rejected_offline(sync_client):
    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "APPROVE_PURCHASE_REQUEST",
                    "payload": {"request_id": str(uuid.uuid4())},
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "FAILED"
    assert "hors ligne" in response.data["results"][0]["error_message"].lower()


@pytest.mark.django_db
def test_purchase_request_offline_pending_not_approved(sync_client):
    from apps.purchasing.models import PurchaseRequest

    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_PURCHASE_REQUEST_DRAFT",
                    "payload": {
                        "description": "Aliment",
                        "quantity": "10",
                        "unit_price_xof": "1000",
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert (
        response.data["results"][0]["result"]["status"]
        == PurchaseRequest.Status.PENDING_APPROVAL
    )
    pr = PurchaseRequest.objects.get(
        id=response.data["results"][0]["result"]["purchase_request_id"]
    )
    assert pr.status == PurchaseRequest.Status.PENDING_APPROVAL


@pytest.mark.django_db
def test_health_record_offline(sync_client):
    client = sync_client["client"]
    animal = sync_client["animal"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_HEALTH_RECORD",
                    "payload": {
                        "animal_id": str(animal.id),
                        "record_type": "TREATMENT",
                        "diagnosis": "Fièvre",
                        "medication": "Antibiotique",
                        "recorded_at": "2026-03-12",
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert response.data["results"][0]["result"]["record_type"] == "TREATMENT"


@pytest.mark.django_db
def test_sync_pull(sync_client):
    from datetime import date
    from decimal import Decimal

    from apps.batches.models import AnimalBatch
    from apps.facilities.models import Building
    from apps.inventory.models import InventoryItem
    from apps.species.models import Species

    farm = sync_client["farm"]
    poultry = Species.objects.get(code="POULTRY")
    AnimalBatch.objects.create(
        farm=farm,
        code="P-1",
        name="Pondeuses",
        species=poultry,
        formed_at=date.today(),
        initial_count=100,
        current_count=100,
        status=AnimalBatch.Status.ACTIVE,
    )
    InventoryItem.objects.create(
        farm=farm,
        code="ALIM-1",
        name="Aliment ponte",
        category=InventoryItem.Category.FEED,
        unit="kg",
        quantity_on_hand=Decimal("50"),
        is_active=True,
    )
    Building.objects.create(
        farm=farm,
        code="PH-1",
        name="Poulailler A",
        building_type=Building.BuildingType.POULTRY_HOUSE,
        is_active=True,
    )

    client = sync_client["client"]
    response = client.get("/api/sync/pull/")
    assert response.status_code == status.HTTP_200_OK
    assert len(response.data["animals"]) >= 1
    assert len(response.data["batches"]) >= 1
    assert response.data["batches"][0]["species_code"] == "POULTRY"
    assert len(response.data["feed_items"]) >= 1
    assert len(response.data["inventory_items"]) >= 1
    assert response.data["inventory_items"][0]["category"] == "FEED"
    assert len(response.data["buildings"]) >= 1
    assert "purchase_requests" in response.data
    assert response.data["settings"]["eggs_per_tray"] == 30



@pytest.mark.django_db
def test_egg_collection_trays_offline(sync_client):
    from datetime import date
    from decimal import Decimal

    from apps.batches.models import AnimalBatch
    from apps.eggs.models import EggCollection
    from apps.eggs.services import ensure_eggs_stock_and_product
    from apps.inventory.models import InventoryItem
    from apps.species.models import Species

    farm = sync_client["farm"]
    poultry = Species.objects.get(code="POULTRY")
    batch = AnimalBatch.objects.create(
        farm=farm,
        code="P-EGG",
        name="Pondeuses sync",
        species=poultry,
        formed_at=date.today(),
        initial_count=50,
        current_count=50,
    )
    item, _ = ensure_eggs_stock_and_product(farm=farm)
    before = item.quantity_on_hand

    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_EGG_COLLECTION",
                    "payload": {
                        "batch": str(batch.id),
                        "unit_mode": "TRAY",
                        "trays_count": 2,
                        "broken": 0,
                        "collected_at": date.today().isoformat(),
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert response.data["results"][0]["result"]["quantity"] == 60
    assert response.data["results"][0]["result"]["net_quantity"] == 60
    item.refresh_from_db()
    assert item.quantity_on_hand == before + Decimal("60")
    assert EggCollection.objects.filter(farm=farm, batch=batch).count() == 1


@pytest.mark.django_db
def test_feed_consumption_offline(sync_client):
    from datetime import date
    from decimal import Decimal

    from apps.batches.models import AnimalBatch
    from apps.eggs.models import FeedConsumption
    from apps.inventory.models import InventoryItem
    from apps.species.models import Species

    farm = sync_client["farm"]
    poultry = Species.objects.get(code="POULTRY")
    batch = AnimalBatch.objects.create(
        farm=farm,
        code="P-FEED",
        name="Lots feed",
        species=poultry,
        formed_at=date.today(),
        initial_count=40,
        current_count=40,
    )
    feed = InventoryItem.objects.create(
        farm=farm,
        code="FEED-X",
        name="Maïs",
        category=InventoryItem.Category.FEED,
        unit="kg",
        quantity_on_hand=Decimal("100"),
        is_active=True,
    )
    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_FEED_CONSUMPTION",
                    "payload": {
                        "batch": str(batch.id),
                        "item": str(feed.id),
                        "quantity": "12.5",
                        "consumed_at": date.today().isoformat(),
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    feed.refresh_from_db()
    assert feed.quantity_on_hand == Decimal("87.5")
    assert FeedConsumption.objects.filter(farm=farm, batch=batch).count() == 1


@pytest.mark.django_db
def test_batch_death_offline(sync_client):
    from datetime import date

    from apps.batches.models import AnimalBatch, BatchEvent
    from apps.species.models import Species

    farm = sync_client["farm"]
    poultry = Species.objects.get(code="POULTRY")
    batch = AnimalBatch.objects.create(
        farm=farm,
        code="P-DEATH",
        name="Lots death",
        species=poultry,
        formed_at=date.today(),
        initial_count=100,
        current_count=100,
    )
    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_BATCH_EVENT",
                    "payload": {
                        "batch": str(batch.id),
                        "event_type": "DEATH",
                        "quantity": 3,
                        "event_date": date.today().isoformat(),
                        "reason": "Terrain",
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert response.data["results"][0]["result"]["current_count"] == 97
    batch.refresh_from_db()
    assert batch.current_count == 97
    assert BatchEvent.objects.filter(
        batch=batch, event_type=BatchEvent.EventType.DEATH
    ).count() == 1


@pytest.mark.django_db
def test_weight_record_offline(sync_client):
    from apps.livestock.models import WeightRecord

    client = sync_client["client"]
    animal = sync_client["animal"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_WEIGHT_RECORD",
                    "payload": {
                        "animal_id": str(animal.id),
                        "weight_kg": "245.5",
                        "recorded_at": "2026-12-15",
                    },
                }
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert WeightRecord.objects.filter(animal=animal).count() == 1


@pytest.mark.django_db
def test_stock_movement_offline(sync_client):
    from decimal import Decimal

    from apps.inventory.models import InventoryItem, StockMovement

    farm = sync_client["farm"]
    item = InventoryItem.objects.create(
        farm=farm,
        code="MED-01",
        name="Antibiotique",
        category=InventoryItem.Category.MEDICINE,
        unit="flacon",
        quantity_on_hand=Decimal("10"),
        alert_threshold=Decimal("2"),
        is_active=True,
    )
    client = sync_client["client"]
    response = client.post(
        "/api/sync/push/",
        {
            "operations": [
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_STOCK_MOVEMENT",
                    "payload": {
                        "item": str(item.id),
                        "movement_type": "OUT",
                        "quantity": "3",
                        "reason": "Traitement terrain",
                    },
                },
                {
                    "client_operation_id": str(uuid.uuid4()),
                    "operation_type": "CREATE_STOCK_MOVEMENT",
                    "payload": {
                        "item": str(item.id),
                        "movement_type": "IN",
                        "quantity": "5",
                        "reference": "REC-001",
                    },
                },
            ]
        },
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.data["results"][0]["status"] == "SYNCED"
    assert response.data["results"][1]["status"] == "SYNCED"
    item.refresh_from_db()
    assert item.quantity_on_hand == Decimal("12.000")
    assert StockMovement.objects.filter(farm=farm, item=item).count() == 2
