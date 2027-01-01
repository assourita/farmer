"""Backup, restauration additive, notifications in-app, tickets support."""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.health.models import HealthRecord
from apps.inventory.models import InventoryItem
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.species.models import Species
from apps.tasks.models import Task

from .models import FarmBackup, InAppNotification, SupportTicket


def build_backup_payload(*, farm) -> dict:
    animals = list(
        Animal.objects.filter(farm=farm, is_archived=False)
        .select_related("species")
        .values(
            "internal_id",
            "tag_number",
            "name",
            "status",
            "sex",
            "origin",
            "birth_date",
            "species__code",
        )[:2000]
    )
    partners = list(
        BusinessPartner.objects.filter(farm=farm).values(
            "name", "partner_type", "phone", "email", "address", "is_active"
        )[:2000]
    )
    inventory = list(
        InventoryItem.objects.filter(farm=farm).values(
            "code",
            "name",
            "category",
            "unit",
            "quantity_on_hand",
            "alert_threshold",
            "indicative_purchase_price",
            "is_active",
        )[:2000]
    )
    for row in animals:
        if row.get("birth_date"):
            row["birth_date"] = row["birth_date"].isoformat()
        for k, v in list(row.items()):
            if isinstance(v, Decimal):
                row[k] = str(v)
    for row in inventory:
        for k, v in list(row.items()):
            if isinstance(v, Decimal):
                row[k] = str(v)

    return {
        "version": 1,
        "farm": {
            "name": farm.name,
            "slug": farm.slug,
            "code": farm.code,
            "city": farm.city,
            "region": farm.region,
        },
        "exported_at": timezone.now().isoformat(),
        "animals": animals,
        "partners": partners,
        "inventory": inventory,
    }


@transaction.atomic
def create_farm_backup(*, farm, user, label: str = "") -> FarmBackup:
    payload = build_backup_payload(farm=farm)
    backup = FarmBackup.objects.create(
        farm=farm,
        label=label or f"Sauvegarde {timezone.localdate().isoformat()}",
        payload=payload,
        animals_count=len(payload["animals"]),
        partners_count=len(payload["partners"]),
        inventory_count=len(payload["inventory"]),
        created_by=user,
    )
    InAppNotification.objects.create(
        farm=farm,
        user=user,
        kind=InAppNotification.Kind.BACKUP,
        title="Sauvegarde créée",
        body=f"{backup.label} — {backup.animals_count} animaux, "
        f"{backup.partners_count} partenaires, {backup.inventory_count} articles.",
        link="/app/support",
        dedupe_key=f"backup:{backup.id}",
    )
    log_action(
        user=user,
        farm=farm,
        action="BACKUP",
        entity_type="FarmBackup",
        entity_id=str(backup.id),
        new_value={"label": backup.label},
    )
    return backup


@transaction.atomic
def restore_farm_backup(*, backup: FarmBackup, user) -> dict:
    """Restauration additive : crée uniquement les fiches absentes (par code / id)."""
    farm = backup.farm
    payload = backup.payload or {}
    report = {"partners_created": 0, "inventory_created": 0, "animals_created": 0}

    for p in payload.get("partners") or []:
        name = (p.get("name") or "").strip()
        if not name:
            continue
        exists = BusinessPartner.objects.filter(farm=farm, name__iexact=name).exists()
        if exists:
            continue
        BusinessPartner.objects.create(
            farm=farm,
            name=name,
            partner_type=p.get("partner_type") or "CLIENT",
            phone=p.get("phone") or "",
            email=p.get("email") or "",
            address=p.get("address") or "",
            is_active=bool(p.get("is_active", True)),
        )
        report["partners_created"] += 1

    for item in payload.get("inventory") or []:
        code = (item.get("code") or "").strip()
        if not code:
            continue
        if InventoryItem.objects.filter(farm=farm, code=code).exists():
            continue
        InventoryItem.objects.create(
            farm=farm,
            code=code,
            name=item.get("name") or code,
            category=item.get("category") or "",
            unit=item.get("unit") or "unité",
            quantity_on_hand=Decimal(str(item.get("quantity_on_hand") or 0)),
            alert_threshold=Decimal(str(item.get("alert_threshold") or 0)),
            indicative_purchase_price=(
                Decimal(str(item["indicative_purchase_price"]))
                if item.get("indicative_purchase_price") not in (None, "")
                else None
            ),
            is_active=bool(item.get("is_active", True)),
        )
        report["inventory_created"] += 1

    for a in payload.get("animals") or []:
        internal_id = (a.get("internal_id") or "").strip()
        if not internal_id:
            continue
        if Animal.objects.filter(farm=farm, internal_id=internal_id).exists():
            continue
        species_code = a.get("species__code") or Species.Code.CATTLE
        species = Species.objects.filter(code=species_code).first()
        if species is None:
            species = Species.objects.first()
        if species is None or species.code == Species.Code.POULTRY:
            continue
        birth = a.get("birth_date") or None
        Animal.objects.create(
            farm=farm,
            internal_id=internal_id,
            tag_number=a.get("tag_number") or "",
            name=a.get("name") or "",
            species=species,
            status=a.get("status") or Animal.Status.ACTIVE,
            sex=a.get("sex") or Animal.Sex.UNKNOWN,
            origin=a.get("origin") or "",
            birth_date=birth,
        )
        report["animals_created"] += 1

    backup.restored_at = timezone.now()
    backup.restored_by = user
    backup.restore_report = report
    backup.save(
        update_fields=["restored_at", "restored_by", "restore_report", "updated_at"]
    )
    InAppNotification.objects.create(
        farm=farm,
        user=user,
        kind=InAppNotification.Kind.BACKUP,
        title="Restauration additive terminée",
        body=(
            f"+{report['animals_created']} animaux, "
            f"+{report['partners_created']} partenaires, "
            f"+{report['inventory_created']} articles."
        ),
        link="/app/support",
        dedupe_key=f"restore:{backup.id}:{backup.restored_at.isoformat()}",
    )
    log_action(
        user=user,
        farm=farm,
        action="RESTORE",
        entity_type="FarmBackup",
        entity_id=str(backup.id),
        new_value=report,
    )
    return report


def sync_farm_notifications(*, farm, user=None) -> int:
    """Génère des notifications pour rappels santé et tâches en retard (dédupliquées)."""
    today = timezone.localdate()
    created = 0
    horizon = today + timedelta(days=7)

    reminders = (
        HealthRecord.objects.filter(
            farm=farm,
            next_action_at__isnull=False,
            next_action_at__lte=horizon,
        )
        .exclude(validation_status=HealthRecord.ValidationStatus.REJECTED)
        .select_related("animal", "batch")[:50]
    )
    for hr in reminders:
        key = f"health:{hr.id}:{hr.next_action_at}"
        if InAppNotification.objects.filter(farm=farm, dedupe_key=key).exists():
            continue
        label = hr.diagnosis or hr.medication or hr.get_record_type_display()
        target = ""
        if hr.animal_id:
            target = hr.animal.tag_number or hr.animal.internal_id
        elif hr.batch_id:
            target = hr.batch.code
        InAppNotification.objects.create(
            farm=farm,
            user=None,
            kind=InAppNotification.Kind.HEALTH,
            title=f"Rappel sanitaire · {hr.next_action_at}",
            body=f"{label}" + (f" — {target}" if target else ""),
            link="/app/health?tab=rappels",
            dedupe_key=key,
        )
        created += 1

    overdue = Task.objects.filter(farm=farm, status=Task.Status.OVERDUE)[:50]
    for task in overdue:
        key = f"task-overdue:{task.id}"
        if InAppNotification.objects.filter(farm=farm, dedupe_key=key).exists():
            continue
        InAppNotification.objects.create(
            farm=farm,
            user=None,
            kind=InAppNotification.Kind.TASK,
            title="Tâche en retard",
            body=task.title,
            link="/app/tasks",
            dedupe_key=key,
        )
        created += 1

    return created


@transaction.atomic
def create_support_ticket(*, farm, user, subject, body, category) -> SupportTicket:
    ticket = SupportTicket.objects.create(
        farm=farm,
        subject=subject,
        body=body,
        category=category or SupportTicket.Category.METIER,
        created_by=user,
    )
    InAppNotification.objects.create(
        farm=farm,
        user=None,
        kind=InAppNotification.Kind.SUPPORT,
        title="Nouveau ticket support",
        body=subject,
        link="/app/support",
        dedupe_key=f"ticket:{ticket.id}",
    )
    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="SupportTicket",
        entity_id=str(ticket.id),
        new_value={"subject": subject},
    )
    return ticket


@transaction.atomic
def reply_support_ticket(*, ticket: SupportTicket, user, reply: str) -> SupportTicket:
    ticket.reply = reply
    ticket.replied_by = user
    ticket.replied_at = timezone.now()
    ticket.status = SupportTicket.Status.ANSWERED
    ticket.save(
        update_fields=["reply", "replied_by", "replied_at", "status", "updated_at"]
    )
    if ticket.created_by_id:
        InAppNotification.objects.create(
            farm=ticket.farm,
            user=ticket.created_by,
            kind=InAppNotification.Kind.SUPPORT,
            title="Réponse support",
            body=ticket.subject,
            link="/app/support",
            dedupe_key=f"ticket-reply:{ticket.id}:{ticket.replied_at.isoformat()}",
        )
    return ticket
