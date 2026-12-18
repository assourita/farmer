from datetime import date, timedelta
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.batches.models import AnimalBatch
from apps.breeding.models import PlannedAction, TabaskiRam
from apps.eggs.models import EggCollection, FeedConsumption
from apps.farms.demo_seed import seed_demo_platform
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.species.models import Species

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def _client(demo, role):
    c = APIClient()
    c.force_authenticate(user=demo["users"][role])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def _new_batch(farm, species_code, name="Lot test", count=100, formed=None):
    return AnimalBatch.objects.create(
        farm=farm, code=f"T-{species_code[:3]}-{count}", name=name,
        species=Species.objects.get(code=species_code), formed_at=formed or date.today(),
        initial_count=count, current_count=count,
    )


def test_new_layer_batch_gets_vaccines_weighings_and_culling(demo):
    batch = _new_batch(demo["farm"], "POULTRY", name="Pondeuses Isa Brown")
    actions = list(batch.planned_actions.all())
    kinds = {a.kind for a in actions}
    assert {PlannedAction.Kind.VACCINE, PlannedAction.Kind.WEIGHING, PlannedAction.Kind.CULL} <= kinds
    cull = next(a for a in actions if a.kind == PlannedAction.Kind.CULL)
    assert cull.due_date == date.today() + timedelta(days=504)
    assert any("Gumboro" in a.label for a in actions)


def test_broiler_batch_is_sold_around_45_days(demo):
    batch = _new_batch(demo["farm"], "POULTRY", name="Poulets de chair Cobb 500")
    cull = batch.planned_actions.get(kind=PlannedAction.Kind.CULL)
    assert cull.due_date == date.today() + timedelta(days=45)


def test_past_steps_are_not_planned_for_an_old_batch(demo):
    batch = _new_batch(demo["farm"], "SHEEP", formed=date.today() - timedelta(days=100))
    assert not batch.planned_actions.filter(due_date__lt=date.today() - timedelta(days=3)).exists()
    assert batch.planned_actions.filter(kind=PlannedAction.Kind.CULL).exists()


def test_plan_api_list_and_mark_done(demo):
    batch = _new_batch(demo["farm"], "GOAT")
    client = _client(demo, Role.SystemCode.LIVESTOCK_MANAGER)
    res = client.get("/api/breeding/plan/", {"batch": str(batch.id)})
    assert res.status_code == 200
    first = res.json()["results"][0]
    done = client.patch(f"/api/breeding/plan/{first['id']}/", {"status": "DONE"}, format="json")
    assert done.status_code == 200, done.content
    assert done.json()["status"] == "DONE" and done.json()["done_by_name"]
    # L'ouvrier lit le plan mais ne le modifie pas.
    worker = _client(demo, Role.SystemCode.EMPLOYEE)
    assert worker.patch(f"/api/breeding/plan/{first['id']}/", {"status": "PENDING"}, format="json").status_code == 403


def test_cost_price_and_minimum_sale_price(demo):
    farm = demo["farm"]
    batch = _new_batch(farm, "SHEEP", count=10)
    client = _client(demo, Role.SystemCode.FARM_MANAGER)
    res = client.patch(
        f"/api/breeding/batches/{batch.id}/economics/",
        {"acquisition_cost_xof": 500000, "other_costs_xof": 50000, "target_margin_pct": 20},
        format="json",
    )
    assert res.status_code == 200, res.content
    data = res.json()
    assert data["costs"]["total_xof"] == 550000
    assert data["cost_per_head_xof"] == 55000
    assert data["min_price_per_head_xof"] == 66000  # 55 000 × 1,2
    # Le comptable voit les coûts ; l'ouvrier non.
    assert _client(demo, Role.SystemCode.ACCOUNTANT).get("/api/breeding/costs/").status_code == 200
    assert _client(demo, Role.SystemCode.EMPLOYEE).get("/api/breeding/costs/").status_code == 403


def test_cost_per_egg_counts_feed_and_net_eggs(demo):
    farm = demo["farm"]
    batch = _new_batch(farm, "POULTRY", name="Pondeuses", count=200)
    item = farm.inventory_items.first()
    FeedConsumption.objects.create(
        farm=farm, batch=batch, item=item, consumed_at=date.today(), quantity=Decimal("50"),
        total_cost_xof=Decimal("30000"),
    )
    EggCollection.objects.create(
        farm=farm, batch=batch, collected_at=date.today(), quantity=620, broken=20
    )
    from apps.breeding.economics import batch_cost

    data = batch_cost(batch)
    assert data["net_eggs"] == 600
    assert data["cost_per_egg_xof"] == 50.0
    assert data["min_price_per_tray_xof"] == 1800  # 50 × 30 × 1,2


def test_tabaski_reservation_flow(demo):
    farm = demo["farm"]
    ram = Animal.objects.create(
        farm=farm, internal_id="BEL-01", name="Tabaski", species=Species.objects.get(code="SHEEP"),
        sex=Animal.Sex.MALE, current_weight_kg=Decimal("62"),
    )
    client = _client(demo, Role.SystemCode.SALES)
    created = client.post(
        "/api/breeding/tabaski/rams/",
        {"animal": str(ram.id), "target_weight_kg": 80, "asking_price_xof": 250000},
        format="json",
    )
    assert created.status_code == 201, created.content
    assert created.json()["progress_pct"] == 78
    ram_id = created.json()["id"]
    res = client.post(
        "/api/breeding/tabaski/reservations/",
        {"ram": ram_id, "customer_name": "Moussa", "customer_phone": "76000000",
         "agreed_price_xof": 240000, "deposit_xof": 100000},
        format="json",
    )
    assert res.status_code == 201, res.content
    assert res.json()["balance_xof"] == "140000"
    double = client.post(
        "/api/breeding/tabaski/reservations/",
        {"ram": ram_id, "customer_name": "Awa", "agreed_price_xof": 260000},
        format="json",
    )
    assert double.status_code == 400
    summary = client.get("/api/breeding/tabaski/summary/").json()
    assert summary["reserved"] == 1 and summary["deposits_xof"] == 100000
    assert summary["balance_xof"] == 140000


def test_tabaski_refuses_poultry(demo):
    farm = demo["farm"]
    hen = Animal.objects.create(farm=farm, internal_id="P-1", species=Species.objects.get(code="POULTRY"))
    client = _client(demo, Role.SystemCode.FARM_MANAGER)
    res = client.post("/api/breeding/tabaski/rams/", {"animal": str(hen.id)}, format="json")
    assert res.status_code == 400
    assert not TabaskiRam.objects.exists()
