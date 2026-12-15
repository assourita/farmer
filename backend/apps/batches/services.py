from django.db import transaction
from django.db.models import F

from .models import AnimalBatch, BatchEvent


@transaction.atomic
def apply_batch_event(
    *,
    farm,
    batch: AnimalBatch,
    event_type: str,
    quantity: int,
    event_date,
    reason: str = "",
    notes: str = "",
    user=None,
) -> BatchEvent:
    if batch.farm_id != farm.id:
        raise ValueError("Le lot n'appartient pas à la ferme active.")
    if batch.status in {
        AnimalBatch.Status.CLOSED,
        AnimalBatch.Status.ARCHIVED,
    }:
        raise ValueError("Ce lot est clos ou archivé — aucun événement possible.")

    # Normalize signed quantity by event type when client sends absolute counts.
    signed = quantity
    if event_type in {
        BatchEvent.EventType.EXIT,
        BatchEvent.EventType.DEATH,
        BatchEvent.EventType.SALE,
    }:
        signed = -abs(quantity)
    elif event_type in {
        BatchEvent.EventType.ENTRY,
        BatchEvent.EventType.BIRTH,
    }:
        signed = abs(quantity)

    new_count = batch.current_count + signed
    if new_count < 0:
        raise ValueError("Effectif du lot insuffisant pour cette opération.")

    event = BatchEvent.objects.create(
        farm=farm,
        batch=batch,
        event_type=event_type,
        quantity=signed,
        event_date=event_date,
        reason=reason,
        notes=notes,
        created_by=user,
    )
    AnimalBatch.objects.filter(pk=batch.pk).update(
        current_count=F("current_count") + signed
    )
    batch.refresh_from_db()
    return event


@transaction.atomic
def close_batch(*, batch: AnimalBatch, user=None, reason: str = "") -> AnimalBatch:
    if batch.status == AnimalBatch.Status.CLOSED:
        raise ValueError("Ce lot est déjà clos.")
    if batch.status == AnimalBatch.Status.ARCHIVED:
        raise ValueError("Un lot archivé ne peut pas être clos.")
    batch.status = AnimalBatch.Status.CLOSED
    if reason:
        note = (batch.observations + "\n" if batch.observations else "") + f"Clôture : {reason}"
        batch.observations = note.strip()
        batch.save(update_fields=["status", "observations", "updated_at"])
    else:
        batch.save(update_fields=["status", "updated_at"])
    return batch
