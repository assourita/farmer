from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm, FarmMembership
from apps.farms.services import add_owner_as_manager
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.permissions.services import provision_farm_roles, set_membership_roles
from apps.species.models import Species
from apps.treasury.models import CashAccount

User = get_user_model()


@pytest.fixture
def multi_owner(db):
    user = User.objects.create_user(username="prop_multi", password="Passw0rd!")
    farm_a = Farm.objects.create(
        name="Ferme A", slug="ferme-a", code="FA-A", city="Bamako"
    )
    farm_b = Farm.objects.create(
        name="Ferme B", slug="ferme-b", code="FA-B", city="Sikasso"
    )
    add_owner_as_manager(farm=farm_a, user=user)

    roles_b = provision_farm_roles(farm_b)
    m = FarmMembership.objects.create(
        farm=farm_b,
        user=user,
        role=roles_b[Role.SystemCode.OWNER],
        is_active=True,
        is_default=False,
    )
    set_membership_roles(membership=m, role_objs=[roles_b[Role.SystemCode.OWNER]])

    species = Species.objects.create(code=Species.Code.CATTLE, name="Bovins")
    Animal.objects.create(
        farm=farm_a, internal_id="A1", species=species, status=Animal.Status.ACTIVE
    )
    Animal.objects.create(
        farm=farm_a, internal_id="A2", species=species, status=Animal.Status.ACTIVE
    )
    Animal.objects.create(
        farm=farm_b, internal_id="B1", species=species, status=Animal.Status.ACTIVE
    )
    CashAccount.objects.create(
        farm=farm_a, code="C1", name="Caisse A", balance_xof=Decimal("100000")
    )
    CashAccount.objects.create(
        farm=farm_b, code="C1", name="Caisse B", balance_xof=Decimal("50000")
    )

    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm_a.id))
    return {
        "client": client,
        "user": user,
        "farm_a": farm_a,
        "farm_b": farm_b,
    }


@pytest.mark.django_db
def test_owner_consolidation_aggregates(multi_owner):
    client = multi_owner["client"]
    res = client.get("/api/reports/consolidation/")
    assert res.status_code == status.HTTP_200_OK
    assert res.data["totals"]["farms_count"] == 2
    assert res.data["totals"]["animals_total"] == 3
    assert res.data["totals"]["treasury_xof"] == "150000"
    names = {f["farm_name"] for f in res.data["farms"]}
    assert names == {"Ferme A", "Ferme B"}


@pytest.mark.django_db
def test_set_active_farm_default(multi_owner):
    client = multi_owner["client"]
    farm_b = multi_owner["farm_b"]
    res = client.post(
        "/api/farms/active/",
        {"farm_id": str(farm_b.id)},
        format="json",
    )
    assert res.status_code == status.HTTP_200_OK
    assert res.data["farm"]["id"] == str(farm_b.id)
    m = FarmMembership.objects.get(user=multi_owner["user"], farm=farm_b)
    assert m.is_default is True
    assert (
        FarmMembership.objects.filter(
            user=multi_owner["user"], is_default=True
        ).count()
        == 1
    )
