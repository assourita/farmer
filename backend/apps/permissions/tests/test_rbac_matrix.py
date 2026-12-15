import pytest
from django.contrib.auth import get_user_model

from apps.farms.models import Farm, FarmMembership
from apps.permissions.models import Role
from apps.permissions.services import (
    provision_farm_roles,
    user_can_approve_financial,
    user_has_permission,
)

User = get_user_model()


@pytest.fixture
def farm_with_roles(db):
    farm = Farm.objects.create(name="Ferme RBAC", slug="ferme-rbac")
    roles = provision_farm_roles(farm)
    return farm, roles


def _member(farm, roles, code, username):
    user = User.objects.create_user(username=username, password="pass12345")
    FarmMembership.objects.create(
        farm=farm, user=user, role=roles[code], is_active=True
    )
    return user


@pytest.mark.django_db
def test_nine_system_roles_provisioned(farm_with_roles):
    farm, roles = farm_with_roles
    assert set(roles.keys()) == {
        Role.SystemCode.OWNER,
        Role.SystemCode.ADMIN,
        Role.SystemCode.FARM_MANAGER,
        Role.SystemCode.LIVESTOCK_MANAGER,
        Role.SystemCode.VET,
        Role.SystemCode.STOREKEEPER,
        Role.SystemCode.ACCOUNTANT,
        Role.SystemCode.SALES,
        Role.SystemCode.EMPLOYEE,
    }
    assert roles[Role.SystemCode.FARM_MANAGER].can_approve_financial is True
    for code, role in roles.items():
        if code != Role.SystemCode.FARM_MANAGER:
            assert role.can_approve_financial is False


@pytest.mark.django_db
def test_only_manager_can_approve_finance(farm_with_roles):
    farm, roles = farm_with_roles
    manager = _member(farm, roles, Role.SystemCode.FARM_MANAGER, "gerant1")
    accountant = _member(farm, roles, Role.SystemCode.ACCOUNTANT, "compta1")
    owner = _member(farm, roles, Role.SystemCode.OWNER, "owner1")
    admin = _member(farm, roles, Role.SystemCode.ADMIN, "admin1")

    assert user_can_approve_financial(user=manager, farm=farm) is True
    assert user_has_permission(
        user=manager, farm=farm, code="purchases.approve"
    )
    for user in (accountant, owner, admin):
        assert user_can_approve_financial(user=user, farm=farm) is False
        assert (
            user_has_permission(user=user, farm=farm, code="purchases.approve")
            is False
        )
        assert (
            user_has_permission(user=user, farm=farm, code="finance.approve")
            is False
        )


@pytest.mark.django_db
def test_role_permission_slices(farm_with_roles):
    farm, roles = farm_with_roles
    vet = _member(farm, roles, Role.SystemCode.VET, "vet1")
    store = _member(farm, roles, Role.SystemCode.STOREKEEPER, "mag1")
    sales = _member(farm, roles, Role.SystemCode.SALES, "com1")
    emp = _member(farm, roles, Role.SystemCode.EMPLOYEE, "ouv1")

    assert user_has_permission(user=vet, farm=farm, code="health.manage")
    assert not user_has_permission(user=vet, farm=farm, code="finance.view")

    assert user_has_permission(user=store, farm=farm, code="inventory.receive")
    assert not user_has_permission(user=store, farm=farm, code="purchases.approve")

    assert user_has_permission(user=sales, farm=farm, code="sales.manage")
    assert not user_has_permission(user=sales, farm=farm, code="payments.record")

    assert user_has_permission(user=emp, farm=farm, code="tasks.self")
    assert not user_has_permission(user=emp, farm=farm, code="animals.create")
