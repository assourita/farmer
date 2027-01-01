from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from apps.batches.models import AnimalBatch
from apps.facilities.models import Building
from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.health.models import HealthRecord
from apps.livestock.models import Animal
from apps.movements.models import AnimalMovement
from apps.species.models import Species
from apps.species.services import ensure_default_species_and_breeds

User = get_user_model()


@pytest.fixture
def two_farms(db):
    owner_a = User.objects.create_user(username="eleveur_a", password="Passw0rd!")
    owner_b = User.objects.create_user(username="eleveur_b", password="Passw0rd!")
    farm_a = Farm.objects.create(name="Ferme Elevage A", slug="ferme-elevage-a")
    farm_b = Farm.objects.create(name="Ferme Elevage B", slug="ferme-elevage-b")
    add_owner_as_manager(farm=farm_a, user=owner_a)
    add_owner_as_manager(farm=farm_b, user=owner_b)
    ensure_default_species_and_breeds()
    cattle = Species.objects.get(code=Species.Code.CATTLE)
    poultry = Species.objects.get(code=Species.Code.POULTRY)
    return {
        "owner_a": owner_a,
        "owner_b": owner_b,
        "farm_a": farm_a,
        "farm_b": farm_b,
        "cattle": cattle,
        "poultry": poultry,
    }


def _client(user, farm):
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return client


@pytest.mark.django_db
def test_create_animal_and_isolation(two_farms):
    ctx = two_farms
    client_a = _client(ctx["owner_a"], ctx["farm_a"])
    create = client_a.post(
        "/api/animals/",
        {
            "internal_id": "BOV-001",
            "tag_number": "ML-001",
            "species": str(ctx["cattle"].id),
            "sex": "FEMALE",
            "status": "ACTIVE",
        },
        format="json",
    )
    assert create.status_code == status.HTTP_201_CREATED
    animal_id = create.data["id"]

    client_b = _client(ctx["owner_b"], ctx["farm_b"])
    denied = client_b.get(f"/api/animals/{animal_id}/")
    assert denied.status_code == status.HTTP_404_NOT_FOUND

    listed_b = client_b.get("/api/animals/")
    assert listed_b.data["count"] == 0


@pytest.mark.django_db
def test_animal_archive_instead_of_delete(two_farms):
    ctx = two_farms
    client = _client(ctx["owner_a"], ctx["farm_a"])
    animal = Animal.objects.create(
        farm=ctx["farm_a"],
        internal_id="BOV-002",
        species=ctx["cattle"],
    )
    response = client.post(f"/api/animals/{animal.id}/archive/")
    assert response.status_code == status.HTTP_200_OK
    animal.refresh_from_db()
    assert animal.is_archived is True
    assert animal.status == Animal.Status.ARCHIVED
    listed = client.get("/api/animals/")
    assert listed.data["count"] == 0


@pytest.mark.django_db
def test_batch_death_updates_count(two_farms):
    ctx = two_farms
    client = _client(ctx["owner_a"], ctx["farm_a"])
    batch_resp = client.post(
        "/api/batches/",
        {
            "code": "VOL-01",
            "name": "Pondeuses 1",
            "species": str(ctx["poultry"].id),
            "building": str(
                Building.objects.create(
                    farm=ctx["farm_a"], code="P1", name="Poulailler 1"
                ).id
            ),
            "formed_at": str(date.today()),
            "initial_count": 100,
        },
        format="json",
    )
    assert batch_resp.status_code == status.HTTP_201_CREATED
    batch_id = batch_resp.data["id"]

    event = client.post(
        "/api/batches/events/create/",
        {
            "batch": batch_id,
            "event_type": "DEATH",
            "quantity": 5,
            "event_date": str(date.today()),
            "reason": "Mortalité",
        },
        format="json",
    )
    assert event.status_code == status.HTTP_201_CREATED
    detail = client.get(f"/api/batches/{batch_id}/")
    assert detail.data["current_count"] == 95
    assert detail.data["initial_count"] == 100

    closed = client.post(
        f"/api/batches/{batch_id}/close/",
        {"reason": "Fin de bande"},
        format="json",
    )
    assert closed.status_code == status.HTTP_200_OK
    assert closed.data["status"] == "CLOSED"

    blocked = client.post(
        "/api/batches/events/create/",
        {
            "batch": batch_id,
            "event_type": "ENTRY",
            "quantity": 10,
            "event_date": str(date.today()),
        },
        format="json",
    )
    assert blocked.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_movement_marks_animal_dead(two_farms):
    ctx = two_farms
    client = _client(ctx["owner_a"], ctx["farm_a"])
    animal = Animal.objects.create(
        farm=ctx["farm_a"],
        internal_id="BOV-003",
        species=ctx["cattle"],
        status=Animal.Status.ACTIVE,
    )
    moved = client.post(
        "/api/movements/",
        {
            "movement_type": "DEATH",
            "animal": str(animal.id),
            "quantity": 1,
            "moved_at": timezone.now().isoformat(),
            "reason": "Maladie",
        },
        format="json",
    )
    assert moved.status_code == status.HTTP_201_CREATED
    animal.refresh_from_db()
    assert animal.status == Animal.Status.DEAD
    assert AnimalMovement.objects.filter(farm=ctx["farm_a"]).count() == 1


@pytest.mark.django_db
def test_health_disease_and_reminder(two_farms):
    ctx = two_farms
    client = _client(ctx["owner_a"], ctx["farm_a"])
    animal = Animal.objects.create(
        farm=ctx["farm_a"],
        internal_id="BOV-004",
        species=ctx["cattle"],
    )
    tomorrow = date.today() + timedelta(days=1)
    record = client.post(
        "/api/health/",
        {
            "record_type": "DISEASE",
            "animal": str(animal.id),
            "recorded_at": str(date.today()),
            "diagnosis": "Fièvre",
            "symptoms": "Abattement",
            "medication": "Antibiotique",
            "next_action_at": str(tomorrow),
        },
        format="json",
    )
    assert record.status_code == status.HTTP_201_CREATED
    animal.refresh_from_db()
    assert animal.status == Animal.Status.SICK

    reminders = client.get("/api/health/reminders/")
    assert reminders.status_code == status.HTTP_200_OK
    assert reminders.data["count"] >= 1


@pytest.mark.django_db
def test_weight_record_updates_current_weight(two_farms):
    ctx = two_farms
    client = _client(ctx["owner_a"], ctx["farm_a"])
    animal = Animal.objects.create(
        farm=ctx["farm_a"],
        internal_id="BOV-005",
        species=ctx["cattle"],
    )
    # Place weights route carefully
    response = client.post(
        "/api/animals/weights/",
        {
            "animal": str(animal.id),
            "recorded_at": str(date.today()),
            "weight_kg": "320.50",
        },
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED
    animal.refresh_from_db()
    assert animal.current_weight_kg == Decimal("320.50")

    listed = client.get("/api/animals/weights/", {"animal": str(animal.id)})
    assert listed.status_code == status.HTTP_200_OK
    assert listed.data["count"] == 1
    assert Decimal(listed.data["results"][0]["weight_kg"]) == Decimal("320.50")

    detail = client.get(f"/api/animals/{animal.id}/")
    assert detail.status_code == status.HTTP_200_OK
    assert detail.data["current_weight_kg"] == "320.50"
