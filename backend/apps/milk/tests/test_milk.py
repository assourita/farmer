"""Traite : stock, parts gardées, animaux en traitement, indicateurs, hors ligne."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.farms.models import Farm
from apps.health.models import HealthRecord
from apps.inventory.models import InventoryItem
from apps.livestock.models import Animal
from apps.milk.models import MilkCollection
from apps.milk.services import ensure_milk_stock_and_product
from apps.partners.models import BusinessPartner
from apps.species.models import Species

pytestmark = pytest.mark.django_db
URL = "/api/milk/collections/"
TODAY = date.today()


@pytest.fixture
def demo():
    data = seed_demo_platform(reset=True)
    MilkCollection.objects.all().delete()
    InventoryItem.objects.filter(code="LAIT").update(quantity_on_hand=0)
    data["cow"] = Animal.objects.get(farm=data["farm"], internal_id="BOV-001")
    return data


def client(demo, code="FARM_MANAGER"):
    c = APIClient()
    c.force_authenticate(user=demo["users"][code])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def milk(demo, code="FARM_MANAGER", **data):
    body = {"collected_at": TODAY.isoformat(), "session": "MORNING", **data}
    return client(demo, code).post(URL, body, format="json")


def stock(demo) -> Decimal:
    return InventoryItem.objects.get(farm=demo["farm"], code="LAIT").quantity_on_hand


def test_only_milk_for_sale_goes_to_stock(demo):
    res = milk(demo, animal=str(demo["cow"].id), quantity_l="6.5", home_use_l="1.5", lost_l="0.5")
    assert res.status_code == 201, res.data
    assert res.data["net_l"] == "4.50"
    assert res.data["species_code"] == "CATTLE"
    assert res.data["animals_milked"] == 1
    assert stock(demo) == Decimal("4.5")


def test_whole_herd_and_refusals(demo):
    goats = Species.objects.get(code="GOAT")
    poultry = Species.objects.get(code="POULTRY")
    assert milk(demo, species=str(goats.id), quantity_l="12", animals_milked=20).status_code == 201
    assert milk(demo, quantity_l="12").status_code == 400  # ni espèce, ni animal
    assert milk(demo, species=str(poultry.id), quantity_l="1").status_code == 400
    assert milk(demo, species=str(goats.id), quantity_l="0").status_code == 400
    assert milk(demo, species=str(goats.id), quantity_l="2", home_use_l="3").status_code == 400
    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    assert milk(demo, species=str(goats.id), quantity_l="2", collected_at=tomorrow).status_code == 400
    assert stock(demo) == Decimal("12")


def test_same_milking_is_not_counted_twice(demo):
    cow = str(demo["cow"].id)
    assert milk(demo, animal=cow, quantity_l="4").status_code == 201
    again = milk(demo, animal=cow, quantity_l="4")
    assert again.status_code == 400 and "déjà" in again.data["detail"]
    assert milk(demo, animal=cow, quantity_l="3", session="EVENING").status_code == 201
    assert stock(demo) == Decimal("7")


def test_male_or_gone_animal_is_refused(demo):
    cow = demo["cow"]
    Animal.objects.filter(pk=cow.pk).update(sex="MALE")
    assert milk(demo, animal=str(cow.id), quantity_l="4").status_code == 400
    Animal.objects.filter(pk=cow.pk).update(sex="FEMALE", status="SOLD")
    assert milk(demo, animal=str(cow.id), quantity_l="4").status_code == 400


def test_milk_of_a_treated_cow_cannot_be_sold(demo):
    cow = demo["cow"]
    HealthRecord.objects.create(
        farm=demo["farm"], animal=cow, record_type="TREATMENT", medication="Antibiotique",
        recorded_at=TODAY - timedelta(days=2), duration_days=3,
    )
    refused = milk(demo, animal=str(cow.id), quantity_l="5")
    assert refused.status_code == 400 and "traitement" in refused.data["detail"]
    assert milk(demo, animal=str(cow.id), quantity_l="5", lost_l="5").status_code == 201
    assert stock(demo) == 0
    # Le traitement couvrait trois jours : il est fini avant-hier + 2 = aujourd'hui.
    HealthRecord.objects.filter(animal=cow).update(duration_days=2)
    assert milk(demo, animal=str(cow.id), quantity_l="5", session="EVENING").status_code == 201


def test_other_farm_animal_is_refused(demo):
    other = Farm.objects.create(name="Autre", slug="autre")
    foreign = Animal.objects.create(farm=other, internal_id="X", species=demo["cow"].species)
    assert milk(demo, animal=str(foreign.id), quantity_l="5").status_code == 400


def test_owner_reads_but_does_not_record(demo):
    assert milk(demo, "OWNER", animal=str(demo["cow"].id), quantity_l="5").status_code == 403
    assert client(demo, "OWNER").get(URL).status_code == 200


def test_no_price_is_imposed_on_a_new_farm():
    farm = Farm.objects.create(name="Nouvelle", slug="nouvelle")
    _, product = ensure_milk_stock_and_product(farm=farm)
    assert product.sale_price_xof == 0


def test_kpi(demo):
    cow = str(demo["cow"].id)
    yesterday = (TODAY - timedelta(days=1)).isoformat()
    milk(demo, animal=cow, quantity_l="4", home_use_l="1")
    milk(demo, animal=cow, quantity_l="2", session="EVENING")
    milk(demo, animal=cow, quantity_l="5", collected_at=yesterday)
    goats = str(Species.objects.get(code="GOAT").id)
    milk(demo, species=goats, quantity_l="9", animals_milked=18)
    price = {"price_xof": "450"}
    assert client(demo, "OWNER").post("/api/milk/price/", price, format="json").status_code == 403
    assert client(demo).post("/api/milk/price/", {"price_xof": "0"}, format="json").status_code == 400
    assert client(demo).post("/api/milk/price/", price, format="json").status_code == 200
    data = client(demo, "OWNER").get("/api/milk/kpi/").data
    assert Decimal(data["liters"]) == 20 and Decimal(data["net_l"]) == 19
    assert len(data["daily"]) == 7 and Decimal(data["daily"][-1]["liters"]) == 15
    assert Decimal(data["value_xof"]) == 19 * 450
    assert data["liters_per_animal"] == "0.95"  # 20 L pour 21 traites
    assert data["by_species"][0]["code"] == "CATTLE"
    top = data["top_animals"][0]
    assert top["internal_id"] == "BOV-001" and top["days"] == 2 and top["liters_per_day"] == "5.5"


def test_milk_is_sold_by_the_litre(demo):
    milk(demo, animal=str(demo["cow"].id), quantity_l="10")
    c = client(demo)
    product = c.get("/api/milk/kpi/").data["product_id"]
    buyer = BusinessPartner.objects.create(farm=demo["farm"], name="Laiterie", partner_type="CLIENT")
    sale = c.post(
        "/api/sales/quick-sale/",
        {"customer": str(buyer.id), "lines": [{"product": product, "quantity": "7.5", "unit_price_xof": "500"}]},
        format="json",
    )
    assert sale.status_code == 201, sale.data
    assert sale.data["order"]["total_xof"] == "3750"
    assert stock(demo) == Decimal("2.5")


def test_offline_milking_is_applied_once(demo):
    op = {
        "client_operation_id": str(uuid.uuid4()),
        "operation_type": "CREATE_MILK_COLLECTION",
        "payload": {"species_code": "CATTLE", "session": "EVENING", "quantity_l": "8.5",
                    "home_use_l": "1", "animals_milked": 4, "collected_at": TODAY.isoformat()},
    }
    for _ in range(2):
        res = client(demo).post("/api/sync/push/", {"operations": [op]}, format="json")
        assert res.data["results"][0]["status"] == "SYNCED", res.data
    row = MilkCollection.objects.get()
    assert row.session == "EVENING" and row.net_l == Decimal("7.5")
    assert stock(demo) == Decimal("7.5")
