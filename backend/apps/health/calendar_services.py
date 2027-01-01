"""Calendrier vaccinal et préparation de rappels WhatsApp/SMS (sans envoi réseau)."""

from __future__ import annotations

from datetime import date, timedelta
from urllib.parse import quote

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.services import log_action
from apps.batches.models import AnimalBatch
from apps.livestock.models import Animal

from .models import HealthNotifyLog, HealthRecord, VaccinationProtocol


def _normalize_phone(phone: str) -> str:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit() or ch == "+")
    if digits.startswith("00"):
        digits = "+" + digits[2:]
    return digits


def whatsapp_url(*, phone: str, message: str) -> str:
    cleaned = _normalize_phone(phone).lstrip("+")
    if not cleaned:
        return ""
    return f"https://wa.me/{cleaned}?text={quote(message)}"


def build_reminder_message(
    *,
    farm_name: str,
    label: str,
    due_date: date | None,
    animal_label: str = "",
    batch_label: str = "",
) -> str:
    target = animal_label or batch_label or "élevage"
    when = due_date.isoformat() if due_date else "à planifier"
    return (
        f"[{farm_name}] Rappel sanitaire : {label} — {target} — échéance {when}. "
        f"Merci de planifier l’intervention."
    )


def _last_vaccination_date(*, farm, protocol: VaccinationProtocol, animal=None, batch=None):
    qs = HealthRecord.objects.filter(
        farm=farm,
        record_type=HealthRecord.RecordType.VACCINATION,
        validation_status=HealthRecord.ValidationStatus.VALIDATED,
    ).filter(Q(protocol=protocol) | Q(medication__iexact=protocol.name) | Q(diagnosis__iexact=protocol.name))
    if animal is not None:
        qs = qs.filter(animal=animal)
    if batch is not None:
        qs = qs.filter(batch=batch)
    row = qs.order_by("-recorded_at").first()
    return row.recorded_at if row else None


def _due_from_protocol(
    *,
    protocol: VaccinationProtocol,
    anchor_start: date | None,
    last_vacc: date | None,
) -> date | None:
    if last_vacc is not None:
        return last_vacc + timedelta(days=protocol.interval_days)
    if protocol.first_due_days is not None and anchor_start is not None:
        return anchor_start + timedelta(days=protocol.first_due_days)
    return None


def compute_vaccination_calendar(
    *, farm, date_from: date, date_to: date
) -> list[dict]:
    """Union next_action_at reminders + dues calculées depuis protocoles actifs."""
    today = timezone.localdate()
    items: list[dict] = []
    seen: set[tuple] = set()

    def add_item(item: dict):
        key = (
            item.get("due_date"),
            item.get("source"),
            str(item.get("protocol_id") or ""),
            str(item.get("animal_id") or ""),
            str(item.get("batch_id") or ""),
            str(item.get("record_id") or ""),
            item.get("label"),
        )
        if key in seen:
            return
        seen.add(key)
        items.append(item)

    # 1) Rappels issus des actes (next_action_at)
    records = (
        HealthRecord.objects.filter(
            farm=farm,
            next_action_at__isnull=False,
            next_action_at__gte=date_from,
            next_action_at__lte=date_to,
        )
        .exclude(validation_status=HealthRecord.ValidationStatus.REJECTED)
        .select_related("animal", "batch", "protocol")
    )
    for rec in records:
        animal_label = ""
        if rec.animal_id:
            a = rec.animal
            animal_label = a.tag_number or a.internal_id or str(a.id)
        batch_label = ""
        if rec.batch_id:
            batch_label = f"{rec.batch.code} — {rec.batch.name}"
        label = (
            (rec.protocol.name if rec.protocol_id else None)
            or rec.diagnosis
            or rec.medication
            or rec.get_record_type_display()
        )
        add_item(
            {
                "due_date": rec.next_action_at.isoformat(),
                "source": "RECORD",
                "label": label,
                "overdue": rec.next_action_at < today,
                "protocol_id": str(rec.protocol_id) if rec.protocol_id else None,
                "protocol_name": rec.protocol.name if rec.protocol_id else None,
                "animal_id": str(rec.animal_id) if rec.animal_id else None,
                "animal_label": animal_label or None,
                "batch_id": str(rec.batch_id) if rec.batch_id else None,
                "batch_label": batch_label or None,
                "record_id": str(rec.id),
                "record_type": rec.record_type,
            }
        )

    # 2) Échéances calculées depuis protocoles
    protocols = VaccinationProtocol.objects.filter(
        farm=farm, is_active=True
    ).select_related("species")
    for protocol in protocols:
        applies_animals = protocol.applies_to in (
            VaccinationProtocol.AppliesTo.ANIMAL,
            VaccinationProtocol.AppliesTo.BOTH,
        )
        applies_batches = protocol.applies_to in (
            VaccinationProtocol.AppliesTo.BATCH,
            VaccinationProtocol.AppliesTo.BOTH,
        )

        if applies_animals:
            animals = Animal.objects.filter(
                farm=farm,
                is_archived=False,
                species=protocol.species,
                status__in=[
                    Animal.Status.ACTIVE,
                    Animal.Status.SICK,
                    Animal.Status.QUARANTINE,
                ],
            )
            for animal in animals:
                last = _last_vaccination_date(
                    farm=farm, protocol=protocol, animal=animal
                )
                due = _due_from_protocol(
                    protocol=protocol,
                    anchor_start=animal.birth_date or animal.acquisition_date,
                    last_vacc=last,
                )
                if due is None or due < date_from or due > date_to:
                    continue
                label = animal.tag_number or animal.internal_id
                add_item(
                    {
                        "due_date": due.isoformat(),
                        "source": "PROTOCOL",
                        "label": protocol.name,
                        "overdue": due < today,
                        "protocol_id": str(protocol.id),
                        "protocol_name": protocol.name,
                        "animal_id": str(animal.id),
                        "animal_label": label,
                        "batch_id": None,
                        "batch_label": None,
                        "record_id": None,
                        "record_type": HealthRecord.RecordType.VACCINATION,
                    }
                )

        if applies_batches:
            batches = AnimalBatch.objects.filter(
                farm=farm,
                species=protocol.species,
                status=AnimalBatch.Status.ACTIVE,
            )
            for batch in batches:
                last = _last_vaccination_date(
                    farm=farm, protocol=protocol, batch=batch
                )
                due = _due_from_protocol(
                    protocol=protocol,
                    anchor_start=batch.formed_at,
                    last_vacc=last,
                )
                if due is None or due < date_from or due > date_to:
                    continue
                add_item(
                    {
                        "due_date": due.isoformat(),
                        "source": "PROTOCOL",
                        "label": protocol.name,
                        "overdue": due < today,
                        "protocol_id": str(protocol.id),
                        "protocol_name": protocol.name,
                        "animal_id": None,
                        "animal_label": None,
                        "batch_id": str(batch.id),
                        "batch_label": f"{batch.code} — {batch.name}",
                        "record_id": None,
                        "record_type": HealthRecord.RecordType.VACCINATION,
                    }
                )

    items.sort(key=lambda x: (x["due_date"], x["label"]))
    return items


def maybe_set_next_action_from_protocol(record: HealthRecord) -> None:
    """Si vaccination liée à un protocole sans next_action_at → recorded_at + interval."""
    if record.record_type != HealthRecord.RecordType.VACCINATION:
        return
    if record.next_action_at is not None:
        return
    protocol = record.protocol
    if protocol is None or not protocol.interval_days:
        return
    record.next_action_at = record.recorded_at + timedelta(days=protocol.interval_days)
    record.save(update_fields=["next_action_at", "updated_at"])


@transaction.atomic
def prepare_health_notify(
    *,
    farm,
    user,
    channel: str,
    phone: str,
    label: str = "",
    due_date: date | None = None,
    related_record: HealthRecord | None = None,
    animal_label: str = "",
    batch_label: str = "",
) -> HealthNotifyLog:
    if channel not in HealthNotifyLog.Channel.values:
        raise ValueError("Canal invalide (WHATSAPP ou SMS).")
    phone_clean = _normalize_phone(phone)
    if len("".join(ch for ch in phone_clean if ch.isdigit())) < 8:
        raise ValueError("Numéro de téléphone invalide.")

    if related_record is not None:
        if not label:
            label = (
                (related_record.protocol.name if related_record.protocol_id else None)
                or related_record.diagnosis
                or related_record.medication
                or related_record.get_record_type_display()
            )
        if due_date is None:
            due_date = related_record.next_action_at
        if not animal_label and related_record.animal_id:
            a = related_record.animal
            animal_label = a.tag_number or a.internal_id or ""
        if not batch_label and related_record.batch_id:
            batch_label = f"{related_record.batch.code} — {related_record.batch.name}"

    message = build_reminder_message(
        farm_name=farm.name,
        label=label or "Suivi sanitaire",
        due_date=due_date,
        animal_label=animal_label,
        batch_label=batch_label,
    )
    wa_url = ""
    if channel == HealthNotifyLog.Channel.WHATSAPP:
        wa_url = whatsapp_url(phone=phone_clean, message=message)

    log = HealthNotifyLog.objects.create(
        farm=farm,
        channel=channel,
        status=HealthNotifyLog.Status.PREPARED,
        target_phone=phone_clean,
        message=message,
        whatsapp_url=wa_url,
        related_record=related_record,
        due_date=due_date,
        label=label or "Suivi sanitaire",
        created_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="PREPARE_NOTIFY",
        entity_type="HealthNotifyLog",
        entity_id=str(log.id),
        new_value={"channel": channel, "phone": phone_clean},
    )
    return log
