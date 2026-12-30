import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm, FarmMembership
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
def test_only_owner_can_approve_financial():
    both = User.objects.create_user(username="patron", password="Passw0rd!")
    manager = User.objects.create_user(username="gerant", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Familiale", slug="ferme-familiale")
    add_owner_as_manager(farm=farm, user=both)
    role = Role.objects.get(farm=farm, code=Role.SystemCode.FARM_MANAGER)
    FarmMembership.objects.create(farm=farm, user=manager, role=role, is_active=True)

    assert user_can_approve_financial(user=both, farm=farm) is True
    assert user_can_approve_financial(user=manager, farm=farm) is False


@pytest.mark.django_db
def test_only_the_platform_admin_opens_a_farm(settings):
    account = {
        "username": "nouveau",
        "email": "nouveau@example.com",
        "password": "Passw0rd!",
        "first_name": "Ali",
        "last_name": "Traore",
    }
    onboard = {
        "general": {"name": "Ferme Test"},
        "owner": {"owner_full_name": "Ali Traoré", "owner_phone": "+22370000009"},
        "location": {"region": "Bamako"},
        "staff": {
            "owner": {"username": "ali", "password": "Bogolan-2027"},
            "manager": {"username": "sidi", "password": "Bogolan-2028"},
        },
    }
    visitor = APIClient()
    assert visitor.post("/api/auth/register/", account, format="json").status_code == 401
    assert visitor.post("/api/farms/onboard/", onboard, format="json").status_code == 401

    admin = APIClient()
    admin.force_authenticate(
        User.objects.create_user(
            username="plateforme", password="Passw0rd!", is_platform_admin=True
        )
    )
    created = admin.post("/api/farms/onboard/", onboard, format="json")
    assert created.status_code == status.HTTP_201_CREATED, created.data
    # L'administrateur ne reçoit pas de session au nom du propriétaire.
    assert "access" not in created.data
    owner = User.objects.get(username="ali")
    assert owner.must_change_password is True

    owner_client = APIClient()
    owner_client.force_authenticate(owner)
    assert (
        owner_client.post("/api/farms/", {"name": "Bis"}, format="json").status_code
        == status.HTTP_403_FORBIDDEN
    )

    settings.PUBLIC_SIGNUP = True
    opened = visitor.post("/api/auth/register/", account, format="json")
    assert opened.status_code == status.HTTP_201_CREATED


@pytest.mark.django_db
def test_login_with_email_or_username():
    User.objects.create_user(
        username="awa", email="awa@example.com", password="Passw0rd!"
    )
    client = APIClient()

    def login(name):
        return client.post(
            "/api/auth/login/", {"username": name, "password": "Passw0rd!"}, format="json"
        ).status_code

    assert login("awa") == 200
    assert login("Awa@Example.com") == 200
    # Adresse partagée : impossible de savoir quel compte ouvrir.
    User.objects.create_user(username="awa2", email="awa@example.com", password="Autre1234!")
    assert login("awa@example.com") == 401
