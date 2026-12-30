import pytest
from django.contrib.auth import get_user_model

from apps.farms.models import Farm, FarmMembership
from apps.permissions.models import Role
from apps.permissions.tests.legacy import provision_all_roles
from apps.permissions.services import (
    lost_access_with_role,
    provision_farm_roles,
    user_can_approve_financial,
    user_has_permission,
)

User = get_user_model()


@pytest.fixture
def farm_with_roles(db):
    farm = Farm.objects.create(name="Ferme RBAC", slug="ferme-rbac")
    roles = provision_all_roles(farm)
    return farm, roles


def _member(farm, roles, code, username):
    user = User.objects.create_user(username=username, password="pass12345")
    FarmMembership.objects.create(
        farm=farm, user=user, role=roles[code], is_active=True
    )
    return user


@pytest.mark.django_db
def test_three_roles_are_provisioned():
    farm = Farm.objects.create(name="Ferme neuve", slug="ferme-neuve")
    roles = provision_farm_roles(farm)
    assert set(roles) == {
        Role.SystemCode.OWNER,
        Role.SystemCode.FARM_MANAGER,
        Role.SystemCode.COURIER,
    }
    assert roles[Role.SystemCode.OWNER].can_approve_financial is True
    assert roles[Role.SystemCode.FARM_MANAGER].can_approve_financial is False
    assert set(
        roles[Role.SystemCode.COURIER].permissions.values_list("code", flat=True)
    ) == {"missions.self"}


@pytest.mark.django_db
def test_only_owner_can_approve_finance(farm_with_roles):
    farm, roles = farm_with_roles
    manager = _member(farm, roles, Role.SystemCode.FARM_MANAGER, "gerant1")
    accountant = _member(farm, roles, Role.SystemCode.ACCOUNTANT, "compta1")
    owner = _member(farm, roles, Role.SystemCode.OWNER, "owner1")
    admin = _member(farm, roles, Role.SystemCode.ADMIN, "admin1")

    assert user_can_approve_financial(user=owner, farm=farm) is True
    assert user_has_permission(
        user=owner, farm=farm, code="purchases.approve"
    )
    for user in (accountant, manager, admin):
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
def test_manager_takes_over_field_work_and_owner_only_reads(farm_with_roles):
    farm, roles = farm_with_roles
    manager = _member(farm, roles, Role.SystemCode.FARM_MANAGER, "gerant1")
    owner = _member(farm, roles, Role.SystemCode.OWNER, "prop1")
    for code in (
        "eggs.record", "milk.record", "health.manage", "health.validate",
        "inventory.receive", "sales.manage", "payments.record", "tasks.manage",
    ):
        assert user_has_permission(user=manager, farm=farm, code=code), code
        assert not user_has_permission(user=owner, farm=farm, code=code), code
    for code in ("eggs.view", "milk.view", "finance.view", "reports.view"):
        assert user_has_permission(user=owner, farm=farm, code=code), code


@pytest.mark.django_db
def test_retired_role_opens_nothing_even_combined(farm_with_roles):
    farm, roles = farm_with_roles
    vet = _member(farm, roles, Role.SystemCode.VET, "vet1")
    assert not user_has_permission(user=vet, farm=farm, code="health.manage")
    assert lost_access_with_role(vet)

    # Propriétaire et ancien comptable : seul « propriétaire » compte encore.
    both = _member(farm, roles, Role.SystemCode.ACCOUNTANT, "mixte1")
    both.farm_memberships.get().roles.set(
        [roles[Role.SystemCode.ACCOUNTANT], roles[Role.SystemCode.OWNER]]
    )
    assert not lost_access_with_role(both)
    assert user_has_permission(user=both, farm=farm, code="finance.view")
    assert not user_has_permission(user=both, farm=farm, code="payments.record")
