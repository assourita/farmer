import base64
import io
import uuid

import pytest
from PIL import Image
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.health.models import HealthRecord
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.synchronization.services import apply_sync_operation

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db, tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    return seed_demo_platform(reset=True)


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (200, 60, 60)).save(buf, "JPEG")
    return buf.getvalue()


def _client(demo, role):
    c = APIClient()
    c.force_authenticate(user=demo["users"][role])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def test_upload_photo_and_list_it_on_the_record(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    record = HealthRecord.objects.create(
        farm=demo["farm"], animal=animal, record_type="OBSERVATION", recorded_at="2026-12-01"
    )
    c = _client(demo, Role.SystemCode.FARM_MANAGER)
    res = c.post(f"/api/health/{record.id}/photos/", {"photo_base64": base64.b64encode(_jpeg()).decode()}, format="json")
    assert res.status_code == 201, res.content
    assert len(c.get(f"/api/health/{record.id}/photos/").json()) == 1
    assert len(c.get(f"/api/health/{record.id}/").json()["photos"]) == 1


def test_text_file_is_refused(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    record = HealthRecord.objects.create(
        farm=demo["farm"], animal=animal, record_type="OBSERVATION", recorded_at="2026-12-01"
    )
    res = _client(demo, Role.SystemCode.FARM_MANAGER).post(
        f"/api/health/{record.id}/photos/", {"photo_base64": base64.b64encode(b"hello").decode()}, format="json"
    )
    assert res.status_code == 400


def test_offline_health_act_carries_its_photos(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    result = apply_sync_operation(
        farm=demo["farm"],
        user=demo["users"][Role.SystemCode.FARM_MANAGER],
        client_operation_id=str(uuid.uuid4()),
        operation_type="CREATE_HEALTH_RECORD",
        payload={
            "animal_id": str(animal.id),
            "record_type": "OBSERVATION",
            "symptoms": "boiterie",
            "photos_base64": [base64.b64encode(_jpeg()).decode(), "pas-une-photo"],
        },
    )
    assert result.status == "SYNCED", result.error_message
    record = HealthRecord.objects.filter(animal=animal, symptoms="boiterie").get()
    assert record.photos.count() == 1
