import pytest

from apps.farms.models import Farm
from apps.permissions.models import Role


@pytest.mark.django_db
def test_non_manager_role_cannot_keep_financial_flag():
    farm = Farm.objects.create(name="Ferme Roles", slug="ferme-roles")
    role = Role(
        farm=farm,
        code=Role.SystemCode.ACCOUNTANT,
        name="Comptable",
        can_approve_financial=True,
    )
    role.save()
    role.refresh_from_db()
    assert role.can_approve_financial is False


@pytest.mark.django_db
def test_manager_role_always_can_approve():
    farm = Farm.objects.create(name="Ferme Roles 2", slug="ferme-roles-2")
    role = Role(
        farm=farm,
        code=Role.SystemCode.FARM_MANAGER,
        name="Gérant",
        can_approve_financial=False,
    )
    role.save()
    role.refresh_from_db()
    assert role.can_approve_financial is True
