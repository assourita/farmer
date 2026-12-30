import base64

import pytest
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.journal.parser import parse_report

WHATSAPP = (
    "Œufs collectés : 145\nŒufs cassés : 4\nPoules malades : 2\n"
    "Aliment restant : 3 sacs\nMortalité : 0"
)
PNG = base64.b64encode(
    base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    )
).decode()


def rows(text):
    return [(r["code"], r["quantity"], r["unit"]) for r in parse_report(text)]


def test_the_users_example_is_understood():
    assert rows(WHATSAPP) == [
        ("EGGS", 145, "œuf"),
        ("EGGS_BROKEN", 4, "œuf"),
        ("SICK", 2, "tête"),
        ("FEED_LEFT", 3, "sac"),
        ("DEATHS", 0, "tête"),
    ]


@pytest.mark.parametrize(
    "text,expected",
    [
        ("Lait : 32,5 l", [("MILK", 32.5, "litre")]),
        ("lot 2 : 12 plateaux", [("EGGS", 12, "plateau")]),
        ("Oeufs 1 200 / 2 morts", [("EGGS", 1200, "œuf"), ("DEATHS", 2, "tête")]),
        ("Lait renversé 3 litres", [("MILK_LOST", 3, "litre")]),
        ("Naissance : 1 veau", [("BIRTHS", 1, "tête")]),
        ("Tout va bien", []),
        ("Bonjour, il est 7h", []),
    ],
)
def test_other_messages(text, expected):
    assert rows(text) == expected


@pytest.fixture
def demo(db):
    demo = seed_demo_platform()

    def client(code):
        c = APIClient()
        c.force_authenticate(demo["users"][code])
        c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
        return c

    return {"owner": client("OWNER"), "manager": client("FARM_MANAGER")}


def test_report_is_recorded_checked_and_corrected(demo, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    res = demo["manager"].post(
        "/api/journal/",
        {"content": WHATSAPP, "reporter_name": "Awa", "photo_base64": PNG},
        format="json",
    )
    assert res.status_code == 201, res.data
    assert res.data["status"] == "TO_CHECK" and res.data["activity"] == "EGGS"
    assert res.data["entered_by_name"] == "Ibrahim Traoré" and res.data["photo"]
    url = f"/api/journal/{res.data['id']}/"

    done = demo["manager"].post(url + "recorded/", {"code": "EGGS"}, format="json")
    assert [i["recorded"] for i in done.data["items"]][:2] == [True, False]
    assert demo["manager"].post(url + "recorded/", {"code": "MILK"}).status_code == 400

    ok = demo["manager"].post(url + "check/", {}, format="json")
    assert ok.data["status"] == "VALIDATED"
    fixed = demo["manager"].post(
        url + "check/", {"content": WHATSAPP.replace("145", "154"), "note": "Recompté"},
        format="json",
    )
    assert fixed.data["status"] == "CORRECTED"
    # L'ancien texte reste consultable, par le propriétaire aussi.
    listed = demo["owner"].get("/api/journal/", {"search": "Awa"}).data["results"][0]
    assert "145" in listed["changes"][-1]["previous_content"]
    assert demo["owner"].post(url + "check/", {}, format="json").status_code == 403


def test_reporter_is_required(demo):
    res = demo["manager"].post("/api/journal/", {"content": "145 œufs"}, format="json")
    assert res.status_code == 400 and "employé" in res.data["detail"]


def test_mobile_report_then_eggs_ticks_the_lines(demo):
    """Saisies hors ligne : le rapport, puis la collecte reprise de ses chiffres."""
    from uuid import uuid4

    from apps.batches.models import AnimalBatch

    def push(kind, payload):
        res = demo["manager"].post(
            "/api/sync/push/",
            {"operations": [{"client_operation_id": str(uuid4()), "operation_type": kind,
                             "payload": payload}]},
            format="json",
        )
        assert res.data["results"][0]["status"] == "SYNCED", res.data

    push("CREATE_DAILY_REPORT", {"content": WHATSAPP, "reporter_name": "Awa"})
    report = demo["manager"].get("/api/journal/", {"search": "Awa"}).data["results"][0]
    batch = AnimalBatch.objects.filter(species__code="POULTRY").first()
    push("CREATE_EGG_COLLECTION", {
        "batch": str(batch.id), "unit_mode": "EGG", "quantity": 145, "broken": 4,
        "grades": {"M": 141}, "collected_at": report["reported_at"][:10], "report": report["id"],
    })
    report = demo["manager"].get("/api/journal/", {"search": "Awa"}).data["results"][0]
    done = {i["code"]: i["recorded"] for i in report["items"]}
    assert done["EGGS"] and done["EGGS_BROKEN"] and not done["SICK"]
