from django.db import transaction
from django.utils import timezone

from apps.batches.models import BatchEvent
from apps.batches.services import apply_batch_event
from apps.livestock.models import Animal

from .models import AnimalMovement


@transaction.atomic
def record_movement(*, farm, data: dict, user=None) -> AnimalMovement:
    movement = AnimalMovement.objects.create(farm=farm, created_by=user, **data)
    animal = movement.animal
    batch = movement.batch

    if animal:
        updates = []
        if movement.movement_type == AnimalMovement.MovementType.DEATH:
            animal.status = Animal.Status.DEAD
            updates.append("status")
        elif movement.movement_type == AnimalMovement.MovementType.SALE:
            animal.status = Animal.Status.SOLD
            updates.append("status")
        elif movement.movement_type == AnimalMovement.MovementType.BATCH_CHANGE:
            if batch:
                animal.batch = batch
                updates.append("batch")
        elif movement.movement_type in {
            AnimalMovement.MovementType.ENCLOSURE_TRANSFER,
            AnimalMovement.MovementType.BUILDING_TRANSFER,
        }:
            if movement.destination:
                animal.enclosure_label = movement.destination
                updates.append("enclosure_label")
        if updates:
            updates.append("updated_at")
            animal.save(update_fields=updates)

    if batch and movement.movement_type in {
        AnimalMovement.MovementType.DEATH,
        AnimalMovement.MovementType.SALE,
        AnimalMovement.MovementType.FARM_ENTRY,
        AnimalMovement.MovementType.FARM_EXIT,
        AnimalMovement.MovementType.BIRTH,
    }:
        event_map = {
            AnimalMovement.MovementType.DEATH: BatchEvent.EventType.DEATH,
            AnimalMovement.MovementType.SALE: BatchEvent.EventType.SALE,
            AnimalMovement.MovementType.FARM_ENTRY: BatchEvent.EventType.ENTRY,
            AnimalMovement.MovementType.FARM_EXIT: BatchEvent.EventType.EXIT,
            AnimalMovement.MovementType.BIRTH: BatchEvent.EventType.BIRTH,
        }
        apply_batch_event(
            farm=farm,
            batch=batch,
            event_type=event_map[movement.movement_type],
            quantity=movement.quantity,
            event_date=(movement.moved_at or timezone.now()).date(),
            reason=movement.reason,
            notes=movement.comment,
            user=user,
        )
    return movement
