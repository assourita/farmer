import pytest
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.health.models import HealthRecord
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.traceability.public import make_token

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def test_public_page_shows_validated_acts_only_and_no_private_data(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    HealthRecord.objects.create(
        farm=demo["farm"], animal=animal, record_type="VACCINATION",
        validation_status="VALIDATED", recorded_at="2026-11-02", medication="Pasteurellose",
        cost_xof=12500,
    )
    HealthRecord.objects.create(
        farm=demo["farm"], animal=animal, record_type="TREATMENT",
        validation_status="PENDING", recorded_at="2026-11-10", medication="Produit non validé",
    )
    res = APIClient().get(f"/api/traceability/verify/{make_token(animal)}/")
    assert res.status_code == 200
    body = res.json()
    products = [h["product"] for h in body["health"]]
    assert "Pasteurellose" in products
    assert "Produit non validé" not in products
    raw = res.content.decode()
    assert "12500" not in raw and "acquisition" not in raw and "cost" not in raw
    assert body["farm"]["name"] == demo["farm"].name


def test_forged_or_unknown_token_is_refused(demo):
    assert APIClient().get("/api/traceability/verify/abc/").status_code == 404
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    token = make_token(animal)
    assert APIClient().get(f"/api/traceability/verify/{token[:-2]}xx/").status_code == 404


def test_farm_member_gets_the_qr_link(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).first()
    c = APIClient()
    c.force_authenticate(user=demo["users"][Role.SystemCode.FARM_MANAGER])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    res = c.get(f"/api/traceability/animals/{animal.id}/verify-link/")
    assert res.status_code == 200
    assert "/verifier/" in res.json()["url"]
    qr = c.get(f"/api/traceability/animals/{animal.id}/verify-qr.svg")
    assert qr.status_code == 200 and qr["Content-Type"] == "image/svg+xml"


def test_scan_resolves_link_token_or_tag(demo):
    animal = Animal.objects.filter(farm=demo["farm"]).exclude(tag_number="").first()
    c = APIClient()
    c.force_authenticate(user=demo["users"][Role.SystemCode.OWNER])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    url = f"https://app.example/verifier/{make_token(animal)}"
    assert c.get("/api/traceability/resolve/", {"code": url}).json()["animal_id"] == str(animal.id)
    assert c.get("/api/traceability/resolve/", {"code": animal.tag_number}).json()["animal_id"] == str(animal.id)
    assert c.get("/api/traceability/resolve/", {"code": "inconnu"}).status_code == 404
