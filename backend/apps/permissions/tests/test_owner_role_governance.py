"""Le gérant ne peut jamais donner le rôle Propriétaire ; le propriétaire administre sa ferme."""

import pytest
from rest_framework.test import APIClient

from apps.employees.models import Employee
from apps.farms.demo_seed import seed_demo_platform
from apps.farms.models import Farm
from apps.permissions.models import Role
from apps.permissions.services import get_user_permission_codes

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def _client(user, farm):
    c = APIClient()
    c.force_authenticate(user=user)
    c.credentials(HTTP_X_FARM_ID=str(farm.id))
    return c


def _assignable(client):
    res = client.get("/api/farms/roles/")
    assert res.status_code == 200, res.content
    return {r["code"]: r["assignable"] for r in res.json()}


def test_roles_list_marks_owner_as_not_assignable_for_manager(demo):
    farm = demo["farm"]
    manager = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    roles = _assignable(manager)
    assert roles[Role.SystemCode.OWNER] is False
    assert roles[Role.SystemCode.FARM_MANAGER] is False
    assert set(roles) == {"OWNER", "FARM_MANAGER", "COURIER"}
    assert not any(roles.values())

    owner = _client(demo["users"][Role.SystemCode.OWNER], farm)
    assert all(_assignable(owner).values())


def test_manager_cannot_create_employee_with_owner_role(demo):
    farm = demo["farm"]
    manager = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    res = manager.post(
        "/api/employees/",
        {"first_name": "Faux", "last_name": "Patron", "role_codes": [Role.SystemCode.OWNER]},
        format="json",
    )
    assert res.status_code == 400
    assert "propriétaire" in str(res.json()).lower()
    assert not Employee.objects.filter(farm=farm, last_name="Patron").exists()


def test_manager_cannot_promote_existing_employee_to_owner(demo):
    farm = demo["farm"]
    manager = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    created = manager.post(
        "/api/employees/",
        {"first_name": "Awa", "last_name": "Ouvriere", "job_title": "Berger", "role_codes": ["EMPLOYEE"]},
        format="json",
    )
    # Ancien code envoyé par une version déjà installée : ignoré, sans erreur.
    assert created.status_code == 201, created.content
    assert created.json()["role_codes"] == []
    res = manager.patch(
        f"/api/employees/{created.json()['id']}/",
        {"role_codes": [Role.SystemCode.OWNER]},
        format="json",
    )
    assert res.status_code == 400


def test_manager_cannot_reach_account_roles_endpoint(demo):
    farm = demo["farm"]
    manager = _client(demo["users"][Role.SystemCode.FARM_MANAGER], farm)
    res = manager.post(
        "/api/farms/members/",
        {"username": "prop.ferme", "role_codes": [Role.SystemCode.OWNER]},
        format="json",
    )
    assert res.status_code == 403


def test_owner_can_create_manager_sheet(demo):
    farm = demo["farm"]
    owner = _client(demo["users"][Role.SystemCode.OWNER], farm)
    res = owner.post(
        "/api/employees/",
        {"first_name": "Ibrahim", "last_name": "Second", "role_codes": [Role.SystemCode.FARM_MANAGER]},
        format="json",
    )
    assert res.status_code == 201, res.content


def test_owner_has_all_farm_admin_permissions(demo):
    farm = demo["farm"]
    codes = get_user_permission_codes(user=demo["users"][Role.SystemCode.OWNER], farm=farm)
    for code in ("users.manage", "employees.manage", "farm.settings", "species.manage", "catalog.manage", "audit.view"):
        assert code in codes, code


def test_demo_farm_no_longer_uses_old_name(demo):
    assert not Farm.objects.filter(name__icontains="Assourita").exists()
