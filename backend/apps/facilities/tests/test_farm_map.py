from datetime import date, timedelta

import pytest
from rest_framework.test import APIClient

from apps.breeding.models import PlannedAction
from apps.farms.demo_seed import seed_demo_platform
from apps.permissions.models import Role

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def _client(demo, role):
    c = APIClient()
    c.force_authenticate(user=demo["users"][role])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def test_map_lists_buildings_and_flags_late_plan(demo):
    res = _client(demo, Role.SystemCode.OWNER).get("/api/facilities/map/")
    assert res.status_code == 200
    body = res.json()
    assert body["zones"], "la ferme de démo a des bâtiments"
    placed = [b for z in body["zones"] for bl in z["buildings"] for b in bl["batches"]]
    batch_id = (placed or body["unplaced"])[0]["id"]
    PlannedAction.objects.filter(batch_id=batch_id).delete()
    PlannedAction.objects.create(
        farm=demo["farm"], batch_id=batch_id, kind="VACCINE", label="Rappel",
        due_date=date.today() - timedelta(days=5),
    )
    body = _client(demo, Role.SystemCode.OWNER).get("/api/facilities/map/").json()
    all_batches = [b for z in body["zones"] for bl in z["buildings"] for b in bl["batches"]] + body["unplaced"]
    target = next(b for b in all_batches if b["id"] == batch_id)
    assert target["state"] == "RED"
    assert body["counts"]["RED"] >= 1


def test_manager_can_read_the_map(demo):
    assert _client(demo, Role.SystemCode.FARM_MANAGER).get("/api/facilities/map/").status_code == 200
