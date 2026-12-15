from datetime import date, timedelta

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.services import add_owner_as_manager
from apps.farms.models import Farm
from apps.health.models import HealthNotifyLog, HealthRecord, VaccinationProtocol
from apps.livestock.models import Animal
from apps.species.models import Species

User = get_user_model()


@pytest.fixture
def health_ctx(db):
    user = User.objects.create_user(
        username="vet_san", password="Passw0rd!", phone="+22370000000"
    )
    farm = Farm.objects.create(name="Ferme Santé", slug="ferme-sante")
    add_owner_as_manager(farm=farm, user=user)
    species = Species.objects.create(code=Species.Code.CATTLE, name="Bovins")
    animal = Animal.objects.create(
        farm=farm,
        internal_id="B-001",
        species=species,
        status=Animal.Status.ACTIVE,
        birth_date=date.today() - timedelta(days=100),
    )
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {
        "client": client,
        "farm": farm,
        "user": user,
        "species": species,
        "animal": animal,
    }


@pytest.mark.django_db
def test_protocol_appears_on_calendar(health_ctx):
    client = health_ctx["client"]
    species = health_ctx["species"]
    # first dose due = birth + 90 → today-100+90 = today-10 (overdue, still in range)
    res = client.post(
        "/api/health/protocols/",
        {
            "species": str(species.id),
            "name": "Pasteurellose",
            "interval_days": 180,
            "first_due_days": 90,
            "applies_to": "ANIMAL",
            "is_active": True,
        },
        format="json",
    )
    assert res.status_code == status.HTTP_201_CREATED

    today = date.today()
    cal = client.get(
        "/api/health/calendar/",
        {
            "from": (today - timedelta(days=30)).isoformat(),
            "to": (today + timedelta(days=30)).isoformat(),
        },
    )
    assert cal.status_code == status.HTTP_200_OK
    labels = [r["label"] for r in cal.data["results"]]
    assert "Pasteurellose" in labels
    assert any(r["source"] == "PROTOCOL" for r in cal.data["results"])


@pytest.mark.django_db
def test_vaccination_sets_next_action_from_protocol(health_ctx):
    client = health_ctx["client"]
    species = health_ctx["species"]
    animal = health_ctx["animal"]
    proto = VaccinationProtocol.objects.create(
        farm=health_ctx["farm"],
        species=species,
        name="Fièvre aphteuse",
        interval_days=90,
        applies_to=VaccinationProtocol.AppliesTo.ANIMAL,
    )
    today = date.today()
    res = client.post(
        "/api/health/",
        {
            "animal": str(animal.id),
            "record_type": "VACCINATION",
            "recorded_at": today.isoformat(),
            "protocol": str(proto.id),
            "diagnosis": "Fièvre aphteuse",
        },
        format="json",
    )
    assert res.status_code == status.HTTP_201_CREATED
    assert res.data["next_action_at"] == (today + timedelta(days=90)).isoformat()
    assert str(res.data["protocol"]) == str(proto.id)


@pytest.mark.django_db
def test_prepare_whatsapp_notify(health_ctx):
    client = health_ctx["client"]
    animal = health_ctx["animal"]
    today = date.today()
    record = HealthRecord.objects.create(
        farm=health_ctx["farm"],
        record_type=HealthRecord.RecordType.VACCINATION,
        animal=animal,
        recorded_at=today,
        next_action_at=today + timedelta(days=7),
        diagnosis="Rappel vaccin",
        medication="Pasteurellose",
    )
    res = client.post(
        "/api/health/notify/prepare/",
        {
            "channel": "WHATSAPP",
            "phone": "+22370123456",
            "record_id": str(record.id),
        },
        format="json",
    )
    assert res.status_code == status.HTTP_201_CREATED
    assert res.data["status"] == HealthNotifyLog.Status.PREPARED
    assert "wa.me" in res.data["whatsapp_url"]
    assert "Rappel sanitaire" in res.data["message"]
    assert HealthNotifyLog.objects.filter(farm=health_ctx["farm"]).count() == 1
