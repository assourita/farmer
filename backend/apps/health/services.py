"""Health report / validation workflow."""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.livestock.models import Animal
from apps.permissions.services import user_has_any_permission, user_has_permission

from .calendar_services import maybe_set_next_action_from_protocol
from .models import HealthRecord


def _can_validate(*, user, farm) -> bool:
    return user_has_any_permission(
        user=user,
        farm=farm,
        codes=("health.validate", "health.manage"),
    )


def _can_manage_clinical(*, user, farm) -> bool:
    return user_has_permission(user=user, farm=farm, code="health.manage")


@transaction.atomic
def create_health_record(*, farm, user, data: dict) -> HealthRecord:
    """
    Ouvrier : observations directes (VALIDATED) ; actes sensibles → PENDING.
    Vétérinaire / responsable santé : actes cliniques VALIDATED immédiatement.
    """
    record_type = data.get("record_type") or HealthRecord.RecordType.OBSERVATION
    can_clinical = _can_manage_clinical(user=user, farm=farm)

    if record_type in HealthRecord.DIRECT_TYPES:
        status = HealthRecord.ValidationStatus.VALIDATED
        validated_by = user
        validated_at = timezone.now()
    elif can_clinical:
        status = HealthRecord.ValidationStatus.VALIDATED
        validated_by = user
        validated_at = timezone.now()
    else:
        # Signalement sensible par non-clinicien → validation obligatoire.
        status = HealthRecord.ValidationStatus.PENDING
        validated_by = None
        validated_at = None

    protocol = data.get("protocol")
    next_action = data.get("next_action_at")
    if (
        next_action is None
        and record_type == HealthRecord.RecordType.VACCINATION
        and protocol is not None
        and protocol.interval_days
    ):
        next_action = data["recorded_at"] + timedelta(days=protocol.interval_days)

    record = HealthRecord.objects.create(
        farm=farm,
        record_type=record_type,
        validation_status=status,
        animal=data.get("animal"),
        batch=data.get("batch"),
        recorded_at=data["recorded_at"],
        diagnosis=data.get("diagnosis", ""),
        symptoms=data.get("symptoms", ""),
        medication=data.get("medication", "")
        or (protocol.name if protocol else ""),
        dosage=data.get("dosage", ""),
        duration_days=data.get("duration_days"),
        cost_xof=data.get("cost_xof"),
        next_action_at=next_action,
        protocol=protocol,
        observations=data.get("observations", ""),
        responsible=data.get("responsible") or user,
        reported_by=user,
        validated_by=validated_by,
        validated_at=validated_at,
    )

    if status == HealthRecord.ValidationStatus.VALIDATED:
        _apply_clinical_side_effects(record)
        maybe_set_next_action_from_protocol(record)

    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="HealthRecord",
        entity_id=str(record.id),
        new_value={
            "type": record.record_type,
            "validation_status": record.validation_status,
        },
    )
    return record


def _apply_clinical_side_effects(record: HealthRecord) -> None:
    animal = record.animal
    if animal and record.record_type == HealthRecord.RecordType.DISEASE:
        if animal.status == Animal.Status.ACTIVE:
            animal.status = Animal.Status.SICK
            animal.save(update_fields=["status", "updated_at"])


@transaction.atomic
def validate_health_record(*, record: HealthRecord, user, note: str = "") -> HealthRecord:
    if record.validation_status == HealthRecord.ValidationStatus.VALIDATED:
        return record
    if record.validation_status == HealthRecord.ValidationStatus.REJECTED:
        raise ValueError("Cet enregistrement a été rejeté.")
    if not _can_validate(user=user, farm=record.farm):
        raise PermissionError("Permission de validation sanitaire insuffisante.")

    old = record.validation_status
    record.validation_status = HealthRecord.ValidationStatus.VALIDATED
    record.validated_by = user
    record.validated_at = timezone.now()
    record.validation_note = note or ""
    record.save(
        update_fields=[
            "validation_status",
            "validated_by",
            "validated_at",
            "validation_note",
            "updated_at",
        ]
    )
    _apply_clinical_side_effects(record)
    maybe_set_next_action_from_protocol(record)
    log_action(
        user=user,
        farm=record.farm,
        action="VALIDATE",
        entity_type="HealthRecord",
        entity_id=str(record.id),
        old_value={"validation_status": old},
        new_value={"validation_status": record.validation_status, "note": note},
    )
    return record


@transaction.atomic
def reject_health_record(*, record: HealthRecord, user, note: str = "") -> HealthRecord:
    if record.validation_status != HealthRecord.ValidationStatus.PENDING:
        raise ValueError("Seuls les enregistrements en attente peuvent être rejetés.")
    if not _can_validate(user=user, farm=record.farm):
        raise PermissionError("Permission de validation sanitaire insuffisante.")
    old = record.validation_status
    record.validation_status = HealthRecord.ValidationStatus.REJECTED
    record.validated_by = user
    record.validated_at = timezone.now()
    record.validation_note = note or ""
    record.save(
        update_fields=[
            "validation_status",
            "validated_by",
            "validated_at",
            "validation_note",
            "updated_at",
        ]
    )
    log_action(
        user=user,
        farm=record.farm,
        action="REJECT",
        entity_type="HealthRecord",
        entity_id=str(record.id),
        old_value={"validation_status": old},
        new_value={"validation_status": record.validation_status, "note": note},
    )
    return record
