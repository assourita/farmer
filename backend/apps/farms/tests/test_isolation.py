import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.permissions.models import Role
from apps.permissions.services import user_can_approve_financial, user_has_farm_access

User = get_user_model()


@pytest.mark.django_db
def test_user_cannot_access_other_farm_detail():
    owner_a = User.objects.create_user(username="owner_a", password="Passw0rd!")
    owner_b = User.objects.create_user(username="owner_b", password="Passw0rd!")

    farm_a = Farm.objects.create(name="Ferme A", slug="ferme-a")
    farm_b = Farm.objects.create(name="Ferme B", slug="ferme-b")
    add_owner_as_manager(farm=farm_a, user=owner_a)
    add_owner_as_manager(farm=farm_b, user=owner_b)

    client = APIClient()
    client.force_authenticate(user=owner_a)
    response = client.get(f"/api/farms/{farm_b.id}/")
    assert response.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_x_farm_id_header_ignored_without_membership():
    owner_a = User.objects.create_user(username="owner_a2", password="Passw0rd!")
    owner_b = User.objects.create_user(username="owner_b2", password="Passw0rd!")
    farm_a = Farm.objects.create(name="Ferme A2", slug="ferme-a2")
    farm_b = Farm.objects.create(name="Ferme B2", slug="ferme-b2")
    add_owner_as_manager(farm=farm_a, user=owner_a)
    add_owner_as_manager(farm=farm_b, user=owner_b)

    assert user_has_farm_access(user=owner_a, farm=farm_a) is True
    assert user_has_farm_access(user=owner_a, farm=farm_b) is False

    client = APIClient()
    client.force_authenticate(user=owner_a)
    client.credentials(HTTP_X_FARM_ID=str(farm_b.id))
    response = client.get("/api/farms/active/")
    assert response.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_only_farm_manager_can_approve_financial():
    manager = User.objects.create_user(username="manager", password="Passw0rd!")
    employee = User.objects.create_user(username="employee", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Familiale", slug="ferme-familiale")
    add_owner_as_manager(farm=farm, user=manager)

    employee_role = Role.objects.get(farm=farm, code=Role.SystemCode.EMPLOYEE)
    from apps.farms.models import FarmMembership

    FarmMembership.objects.create(
        farm=farm, user=employee, role=employee_role, is_active=True
    )

    assert user_can_approve_financial(user=manager, farm=farm) is True
    assert user_can_approve_financial(user=employee, farm=farm) is False


@pytest.mark.django_db
def test_register_login_and_create_farm():
    client = APIClient()
    register = client.post(
        "/api/auth/register/",
        {
            "username": "nouveau",
            "email": "nouveau@example.com",
            "password": "Passw0rd!",
            "first_name": "Ali",
            "last_name": "Traore",
        },
        format="json",
    )
    assert register.status_code == status.HTTP_201_CREATED

    login = client.post(
        "/api/auth/login/",
        {"username": "nouveau", "password": "Passw0rd!"},
        format="json",
    )
    assert login.status_code == status.HTTP_200_OK
    token = login.data["access"]
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    create = client.post(
        "/api/farms/",
        {"name": "Ferme Test", "city": "Bamako", "region": "Bamako"},
        format="json",
    )
    assert create.status_code == status.HTTP_201_CREATED
    assert create.data["farm"]["name"] == "Ferme Test"
    assert create.data["membership"]["role_code"] == Role.SystemCode.FARM_MANAGER
