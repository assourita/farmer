import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.assist.providers import FAKE_RECEIPT
from apps.assist.receipt_parser import parse_receipt
from apps.assist.voice_parser import parse_command
from apps.farms.demo_seed import seed_demo_platform
from apps.permissions.models import Role


def test_receipt_parser_reads_total_date_supplier_and_lines():
    draft = parse_receipt(FAKE_RECEIPT)
    assert draft["supplier"] == "PROVENDERIE DU SAHEL SARL"
    assert draft["number"] == "F-2026-0412"
    assert draft["date"] == "2026-12-14"
    assert draft["total_xof"] == 222000
    assert draft["category"] == "FEED"
    assert draft["lines"][0] == {
        "description": "Aliment ponte (sac 50 kg)", "quantity": 10.0,
        "unit_price_xof": 17500, "total_xof": 175000,
    }


def test_receipt_parser_without_total_word_takes_largest_amount():
    draft = parse_receipt("Boutique Keita\n12-11-26\nVaccin Newcastle 15.000\nSeringues 2.500")
    assert draft["total_xof"] == 15000
    assert draft["date"] == "2026-11-12"
    assert draft["category"] == "HEALTH"


@pytest.mark.parametrize(
    "text,intent,qty,unit",
    [
        ("12 plateaux lot A", "EGGS", 12, "TRAY"),
        ("deux morts poulailler 2", "DEATH", 2, "HEAD"),
        ("aliment 3 sacs", "FEED", 3, "BAG"),
        ("lot 3 cent vingt oeufs", "EGGS", 120, "EGG"),
        ("shɛ kili plato tan ni fila", "EGGS", 12, "TRAY"),
        ("saga kelen sara", "DEATH", 1, "HEAD"),
        ("bi saba ni duuru plato", "EGGS", 35, "TRAY"),
        ("pesée 45 kg", "WEIGHT", 45, "KG"),
        ("quatre-vingt plateaux", "EGGS", 80, "TRAY"),
    ],
)
def test_voice_parser_french_and_bambara(text, intent, qty, unit):
    cmd = parse_command(text)
    assert cmd["intent"] == intent, cmd
    assert cmd["quantity"] == qty, cmd
    assert cmd["unit"] == unit, cmd


def test_voice_parser_reports_missing_parts():
    cmd = parse_command("bonjour")
    assert set(cmd["missing"]) == {"action", "quantité"}


@pytest.mark.django_db
def test_receipt_and_voice_endpoints():
    demo = seed_demo_platform(reset=True)
    manager = APIClient()
    manager.force_authenticate(user=demo["users"][Role.SystemCode.FARM_MANAGER])
    manager.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    photo = SimpleUploadedFile("recu.jpg", b"\xff\xd8fake", content_type="image/jpeg")
    res = manager.post("/api/assist/receipt/", {"image": photo}, format="multipart")
    assert res.status_code == 200, res.content
    assert res.json()["draft"]["total_xof"] == 222000 and res.json()["sandbox"] is True

    worker = APIClient()
    worker.force_authenticate(user=demo["users"][Role.SystemCode.EMPLOYEE])
    worker.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    voice = worker.post("/api/assist/voice/", {"text": "15 plateaux lot B"}, format="json")
    assert voice.status_code == 200
    assert voice.json()["command"]["quantity"] == 15
    # L'ouvrier ne lit pas les factures fournisseurs.
    assert worker.post("/api/assist/receipt/", {"text": "x"}, format="json").status_code == 403
