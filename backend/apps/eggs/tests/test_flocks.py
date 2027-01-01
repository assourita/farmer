"""Poules et œufs ensemble : suivi par lot et par bâtiment, jamais à l'unité."""

from datetime import date, timedelta
from importlib import import_module

import pytest
from django.apps import apps as django_apps
from rest_framework.test import APIClient

from apps.batches.models import AnimalBatch
from apps.eggs.models import EggCollection
from apps.facilities.models import Building
from apps.farms.demo_seed import seed_demo_platform
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.species.models import Species

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo():
    return seed_demo_platform()


def _client(demo, role=Role.SystemCode.FARM_MANAGER):
    client = APIClient()
    client.force_authenticate(user=demo["users"][role])
    client.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return client


def _new(client, **extra):
    poultry = Species.objects.get(code="POULTRY")
    return client.post(
        "/api/batches/",
        {
            "code": "P-2",
            "name": "Pondeuses 2",
            "species": str(poultry.id),
            "formed_at": str(date.today()),
            "initial_count": 200,
            **extra,
        },
        format="json",
    )


def test_poultry_batch_needs_a_building(demo):
    client = _client(demo)
    refused = _new(client)
    assert refused.status_code == 400 and "building" in refused.data
    house = Building.objects.get(farm=demo["farm"], code="BAT-B")
    created = _new(client, building=str(house.id))
    assert created.status_code == 201
    assert created.data["building_name"] == "Bâtiment B"
    assert created.data["species_code"] == "POULTRY"
    # Retirer le bâtiment n'est pas possible, en changer l'est.
    url = f"/api/batches/{created.data['id']}/"
    other = Building.objects.get(farm=demo["farm"], code="BAT-A")
    moved = client.patch(url, {"building": str(other.id)}, format="json")
    assert moved.data["enclosure_label"] == "Bâtiment A"
    # Une modification sans rapport ne réclame rien.
    assert client.patch(url, {"name": "Rousses"}, format="json").status_code == 200


def test_building_from_another_farm_is_refused(demo):
    from apps.farms.models import Farm

    other = Farm.objects.create(name="Autre", slug="autre")
    foreign = Building.objects.create(farm=other, code="X", name="X")
    assert _new(_client(demo), building=str(foreign.id)).status_code == 400


def test_flocks_group_hens_and_eggs_by_building(demo):
    client = _client(demo)
    batch = AnimalBatch.objects.get(farm=demo["farm"], code="LOT-PONTE-01")
    client.post(
        "/api/batches/events/create/",
        {"batch": str(batch.id), "event_type": "DEATH", "quantity": 2, "event_date": str(date.today())},
        format="json",
    )
    data = client.get("/api/eggs/flocks/").data
    assert data["heads"] == 480 and data["deaths"] == 2
    houses = {b["code"]: b for b in data["buildings"]}
    assert set(houses) == {"BAT-A", "BAT-B"}
    row = houses["BAT-A"]["batches"][0]
    assert row["eggs_today"] == 412 and row["eggs_broken"] == 8
    assert row["lay_rate_pct"] == round(412 / 480 * 100, 1)
    assert houses["BAT-B"]["batches"] == [] and data["unplaced"] == []
    owner = _client(demo, Role.SystemCode.OWNER)
    assert owner.get("/api/eggs/flocks/?days=30").data["days"] == 30
    assert _client(demo, Role.SystemCode.COURIER).get("/api/eggs/flocks/").status_code == 403


def test_collection_takes_the_building_of_the_batch(demo):
    batch = AnimalBatch.objects.get(farm=demo["farm"], code="LOT-PONTE-01")
    res = _client(demo).post(
        "/api/eggs/collections/",
        {"batch": str(batch.id), "collected_at": str(date.today() - timedelta(days=1)), "quantity": 300},
        format="json",
    )
    assert res.status_code == 201
    assert str(res.data["building"]) == str(batch.building_id)


def test_other_batches_list_leaves_poultry_out(demo):
    client = _client(demo)
    assert client.get("/api/batches/").data["count"] == 1
    assert client.get("/api/batches/?without_poultry=1").data["count"] == 0
    assert client.get("/api/batches/?species__code=POULTRY").data["count"] == 1


def test_migrations_place_batches_and_archive_single_hens(demo):
    farm = demo["farm"]
    poultry = Species.objects.get(code="POULTRY")
    hen = Animal.objects.create(farm=farm, internal_id="VOL-9", species=poultry)
    house_b = Building.objects.get(farm=farm, code="BAT-B")
    by_eggs = AnimalBatch.objects.create(
        farm=farm, code="P-9", name="P9", species=poultry, formed_at=date.today()
    )
    EggCollection.objects.create(
        farm=farm, batch=by_eggs, building=house_b, collected_at=date.today(), quantity=3
    )
    AnimalBatch.objects.filter(code="LOT-PONTE-01").update(building=None)
    import_module("apps.batches.migrations.0003_batch_building").place_poultry(django_apps, None)
    import_module("apps.livestock.migrations.0003_archive_individual_poultry").archive_poultry(
        django_apps, None
    )
    assert AnimalBatch.objects.get(code="LOT-PONTE-01").building.code == "BAT-A"
    by_eggs.refresh_from_db()
    assert by_eggs.building_id == house_b.id
    hen.refresh_from_db()
    assert hen.is_archived
    assert Animal.objects.get(internal_id="BOV-001").is_archived is False
