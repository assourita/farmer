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


@pytest.mark.parametrize(
    "code, sees_cash, sees_receivables",
    [
        ("FARM_MANAGER", True, True),
        ("ACCOUNTANT", True, True),
        ("SALES", False, True),
        ("STOREKEEPER", False, False),
        ("LIVESTOCK_MANAGER", False, False),
        ("VET", False, False),
        ("EMPLOYEE", False, False),
    ],
)
def test_dashboard_money_depends_on_role(client_for, code, sees_cash, sees_receivables):
    client = client_for(code)
    data = client.get("/api/reports/dashboard/").data
    assert ("treasury_total_xof" in data["finance"]) is sees_cash
    assert ("customer_receivable_xof" in data["commercial"]) is sees_receivables
    for path in ("finance", "owner-period", "accounting-export"):
        status = client.get(f"/api/reports/{path}/").status_code
        assert (status == 200) is sees_cash, path


def test_manager_and_livestock_manager_can_read_eggs(client_for):
    for code in ("FARM_MANAGER", "LIVESTOCK_MANAGER"):
        assert client_for(code).get("/api/eggs/summary/today/").status_code == 200
