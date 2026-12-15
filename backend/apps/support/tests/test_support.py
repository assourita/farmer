from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.inventory.models import InventoryItem
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.species.models import Species
from apps.support.models import FarmBackup, InAppNotification, SupportTicket
from apps.tasks.models import Task

User = get_user_model()


@pytest.fixture
def support_ctx(db):
    user = User.objects.create_user(username="supp_mgr", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Support", slug="ferme-support", code="FS-1")
    add_owner_as_manager(farm=farm, user=user)
    species = Species.objects.create(code=Species.Code.GOAT, name="Caprins")
    Animal.objects.create(
        farm=farm, internal_id="C-1", species=species, status=Animal.Status.ACTIVE
    )
    BusinessPartner.objects.create(
        farm=farm, name="Client Test", partner_type="CLIENT"
    )
    InventoryItem.objects.create(
        farm=farm,
        code="FEED-X",
        name="Aliment",
        quantity_on_hand=Decimal("10"),
        alert_threshold=Decimal("2"),
    )
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {"client": client, "farm": farm, "user": user, "species": species}


@pytest.mark.django_db
def test_backup_restore_additive(support_ctx):
    client = support_ctx["client"]
    farm = support_ctx["farm"]

    res = client.post("/api/support/backups/", {"label": "Snap 1"}, format="json")
    assert res.status_code == status.HTTP_201_CREATED
    backup_id = res.data["id"]
    assert res.data["animals_count"] == 1

    # Delete animal then restore → recreated
    Animal.objects.filter(farm=farm).delete()
    assert Animal.objects.filter(farm=farm).count() == 0

    restore = client.post(f"/api/support/backups/{backup_id}/restore/", {}, format="json")
    assert restore.status_code == status.HTTP_200_OK
    assert restore.data["report"]["animals_created"] == 1
    assert Animal.objects.filter(farm=farm, internal_id="C-1").exists()

    dl = client.get(f"/api/support/backups/{backup_id}/download/")
    assert dl.status_code == status.HTTP_200_OK
    assert b"animals" in dl.content


@pytest.mark.django_db
def test_support_ticket_and_notifications(support_ctx):
    client = support_ctx["client"]
    farm = support_ctx["farm"]

    t = client.post(
        "/api/support/tickets/",
        {
            "subject": "Aide collecte œufs",
            "body": "Comment saisir les plateaux ?",
            "category": "METIER",
        },
        format="json",
    )
    assert t.status_code == status.HTTP_201_CREATED
    assert SupportTicket.objects.filter(farm=farm).count() == 1

    Task.objects.create(
        farm=farm,
        title="Soin en retard",
        status=Task.Status.OVERDUE,
        priority=Task.Priority.MEDIUM,
    )
    sync = client.post("/api/support/notifications/sync/", {}, format="json")
    assert sync.status_code == status.HTTP_200_OK
    assert sync.data["created"] >= 1

    notif = client.get("/api/support/notifications/?unread=1")
    assert notif.status_code == status.HTTP_200_OK
    assert notif.data["unread_count"] >= 1

    mark = client.post("/api/support/notifications/read/", {}, format="json")
    assert mark.status_code == status.HTTP_200_OK
    assert (
        InAppNotification.objects.filter(farm=farm, read_at__isnull=True).count() == 0
    )
