import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.models import FarmMembership
from apps.permissions.services import provision_farm_roles

pytestmark = pytest.mark.django_db


@pytest.fixture
def client_for(db):
    farm = Farm.objects.create(name="Ferme Vue", slug="ferme-vue")
    roles = provision_farm_roles(farm)

    def make(code):
        user = get_user_model().objects.create_user(username=code.lower())
        FarmMembership.objects.create(user=user, farm=farm, role=roles[code])
        client = APIClient()
        client.force_authenticate(user=user)
        client.credentials(HTTP_X_FARM_ID=str(farm.id))
        return client

    return make


@pytest.mark.parametrize("code", ["FARM_MANAGER", "OWNER"])
def test_both_roles_see_money_eggs_and_milk(client_for, code):
    client = client_for(code)
    data = client.get("/api/reports/dashboard/").data
    assert "treasury_total_xof" in data["finance"]
    assert "customer_receivable_xof" in data["commercial"]
    for path in (
        "reports/finance", "reports/owner-period", "reports/accounting-export",
        "eggs/summary/today", "milk/kpi",
    ):
        assert client.get(f"/api/{path}/").status_code == 200, path
