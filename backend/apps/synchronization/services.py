"""Apply offline client operations with idempotency. No financial approval offline."""

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.audit.services import log_action
from apps.livestock.models import Animal
from apps.permissions.services import user_has_any_permission
from apps.tasks.models import Task, TaskStatusHistory
from apps.tasks.services import can_update_task

from .models import SyncOperation

# Type d'opération hors ligne → permissions (une suffit). Doit rester aligné
# sur les permissions des vues en ligne équivalentes.
OFFLINE_OPERATION_PERMISSIONS = {
    "CREATE_TASK": ("tasks.manage", "team.manage", "tasks.self"),
    "UPDATE_TASK_STATUS": ("tasks.manage", "team.manage", "tasks.self"),
    "CREATE_ANIMAL_OBSERVATION": ("health.report", "health.manage", "animals.update"),
    "CREATE_PURCHASE_REQUEST_DRAFT": ("purchases.request",),
    "CREATE_HEALTH_RECORD": ("health.manage", "health.report"),
    "CREATE_EGG_COLLECTION": ("eggs.record", "batches.manage"),
    "CREATE_MILK_COLLECTION": ("milk.record",),
    "CREATE_FEED_CONSUMPTION": ("eggs.record", "inventory.issue", "batches.manage"),
    "CREATE_BATCH_EVENT": ("batches.manage",),
    "CREATE_WEIGHT_RECORD": ("animals.update",),
    "MISSION_PICKUP": ("missions.self",),
    "MISSION_DELIVER": ("missions.self",),
    "MISSION_INCIDENT": ("missions.self",),
    "CREATE_DAILY_REPORT": ("journal.record",),
    "CREATE_STOCK_MOVEMENT": (
        "inventory.receive",
        "inventory.issue",
        "inventory.manage",
    ),
}
ALLOWED_OFFLINE_TYPES = set(OFFLINE_OPERATION_PERMISSIONS)


class SyncRejected(Exception):
    def __init__(self, message: str, status: str = SyncOperation.Status.FAILED):
        super().__init__(message)
        self.status = status


@transaction.atomic
def apply_sync_operation(
    *,
    farm,
    user,
    client_operation_id,
    operation_type: str,
    payload: dict,
    client_created_at=None,
) -> SyncOperation:
    existing = SyncOperation.objects.filter(
        farm=farm, client_operation_id=client_operation_id
    ).first()
    if existing:
        return existing

    if operation_type not in ALLOWED_OFFLINE_TYPES:
        raise SyncRejected(
            f"Type d'opération non autorisé hors ligne: {operation_type}",
            SyncOperation.Status.FAILED,
        )

    # Hard rule: never approve financial commitments offline.
    if operation_type in {
        "APPROVE_PURCHASE_REQUEST",
        "CONFIRM_PAYMENT",
        "VALIDATE_EXPENSE",
    }:
        raise SyncRejected(
            "Validation financière définitive interdite hors ligne.",
            SyncOperation.Status.FAILED,
        )

    if not user_has_any_permission(
        user=user, farm=farm, codes=OFFLINE_OPERATION_PERMISSIONS[operation_type]
    ):
        raise SyncRejected("Permission insuffisante pour cette action.")

    op = SyncOperation.objects.create(
        farm=farm,
        client_operation_id=client_operation_id,
        user=user,
        operation_type=operation_type,
        payload=payload or {},
        status=SyncOperation.Status.SYNCING,
        client_created_at=client_created_at,
    )

    try:
        if operation_type.startswith("MISSION_"):
            result = _dispatch_mission(
                farm=farm,
                user=user,
                operation_type=operation_type,
                payload=payload or {},
                at=client_created_at,
            )
        else:
            result = _dispatch(
                farm=farm, user=user, operation_type=operation_type, payload=payload or {}
            )
            _mark_report_lines(
                farm=farm, user=user, operation_type=operation_type, payload=payload or {}
            )
        op.status = SyncOperation.Status.SYNCED
        op.result = result
        op.save(update_fields=["status", "result", "updated_at"])
        log_action(
            user=user,
            farm=farm,
            action="SYNC",
            entity_type="SyncOperation",
            entity_id=str(op.id),
            new_value={"type": operation_type, "client_id": str(client_operation_id)},
        )
    except SyncRejected as exc:
        op.status = exc.status
        op.error_message = str(exc)
        op.save(update_fields=["status", "error_message", "updated_at"])
        raise
    except Exception as exc:  # noqa: BLE001
        op.status = SyncOperation.Status.FAILED
        op.error_message = str(exc)
        op.save(update_fields=["status", "error_message", "updated_at"])
        raise SyncRejected(str(exc)) from exc

    return op


def _payload_photo(payload: dict):
    from apps.common.images import decode_base64, image_file

    encoded = payload.get("photo_base64")
    return image_file(decode_base64(encoded)) if encoded else None


# Lignes du rapport reportées par chaque saisie faite depuis le journal.
REPORT_LINES = {
    "CREATE_EGG_COLLECTION": ["EGGS", "EGGS_BROKEN"],
    "CREATE_MILK_COLLECTION": ["MILK", "MILK_LOST"],
}


def _mark_report_lines(*, farm, user, operation_type: str, payload: dict) -> None:
    codes = REPORT_LINES.get(operation_type)
    if not codes or not payload.get("report"):
        return
    from apps.journal.models import DailyReport
    from apps.journal.services import mark_recorded

    report = DailyReport.objects.filter(farm=farm, id=payload["report"]).first()
    if report is None:
        return
    try:
        mark_recorded(report=report, user=user, codes=codes)
    except ValueError:
        pass  # Rapport corrigé entre-temps : la saisie, elle, reste valable.


def _dispatch_mission(*, farm, user, operation_type: str, payload: dict, at) -> dict:
    """Étapes du coursier faites sans réseau, à l'heure réelle du téléphone."""
    from apps.missions import services
    from apps.missions.models import DeliveryMission

    common = {
        "mission_id": payload.get("mission"),
        "farm": farm,
        "courier": user,
        "note": payload.get("note") or "",
        "at": at,
    }
    try:
        if operation_type == "MISSION_PICKUP":
            mission = services.pick_up(lines=payload.get("lines"), **common)
        elif operation_type == "MISSION_DELIVER":
            mission = services.deliver(
                lines=payload.get("lines"),
                receiver_name=payload.get("receiver_name") or "",
                cash_collected_xof=payload.get("cash_collected_xof") or 0,
                photo=_payload_photo(payload),
                **common,
            )
        else:
            mission = services.report_incident(photo=_payload_photo(payload), **common)
    except DeliveryMission.DoesNotExist as exc:
        raise SyncRejected(
            "Livraison introuvable.", SyncOperation.Status.CONFLICT
        ) from exc
    except ValueError as exc:
        raise SyncRejected(str(exc)) from exc
    return {"mission_id": str(mission.id), "status": mission.status}


def _dispatch(*, farm, user, operation_type: str, payload: dict) -> dict:
    if operation_type == "CREATE_DAILY_REPORT":
        from apps.journal.services import record_report

        report = record_report(
            farm=farm,
            user=user,
            content=payload.get("content"),
            reporter_name=payload.get("reporter_name") or "",
            reported_at=parse_client_datetime(payload.get("reported_at")),
            source=payload.get("source") or "",
            photo=_payload_photo(payload),
        )
        return {"daily_report_id": str(report.id)}

    if operation_type == "CREATE_TASK":
        task = Task.objects.create(
            farm=farm,
            title=payload.get("title") or "Tâche terrain",
            description=payload.get("description", ""),
            priority=payload.get("priority", Task.Priority.MEDIUM),
            status=Task.Status.TODO,
            created_by=user,
        )
        TaskStatusHistory.objects.create(
            farm=farm,
            task=task,
            from_status="",
            to_status=task.status,
            changed_by=user,
            note="Créée hors ligne",
        )
        return {"task_id": str(task.id)}

    if operation_type == "UPDATE_TASK_STATUS":
        task_id = payload.get("task_id")
        new_status = payload.get("status")
        task = Task.objects.filter(farm=farm, id=task_id).first()
        if task is None:
            raise SyncRejected("Tâche introuvable.", SyncOperation.Status.CONFLICT)
        if not can_update_task(user=user, farm=farm, task=task):
            raise SyncRejected("Cette tâche ne vous est pas assignée.")
        old = task.status
        if new_status not in Task.Status.values:
            raise SyncRejected("Statut de tâche invalide.")
        task.status = new_status
        if new_status == Task.Status.COMPLETED:
            task.completed_at = timezone.now()
        task.save(update_fields=["status", "completed_at", "updated_at"])
        TaskStatusHistory.objects.create(
            farm=farm,
            task=task,
            from_status=old,
            to_status=new_status,
            changed_by=user,
            note=payload.get("note", "Sync mobile"),
        )
        return {"task_id": str(task.id), "status": task.status}

    if operation_type == "CREATE_ANIMAL_OBSERVATION":
        animal_id = payload.get("animal_id")
        animal = Animal.objects.filter(farm=farm, id=animal_id).first()
        if animal is None:
            raise SyncRejected("Animal introuvable.", SyncOperation.Status.CONFLICT)
        note = (payload.get("observation") or "").strip()
        if not note:
            raise SyncRejected("Observation vide.")
        stamp = timezone.localtime().strftime("%Y-%m-%d %H:%M")
        animal.observations = (
            f"{animal.observations}\n[{stamp} mobile] {note}".strip()
        )
        animal.save(update_fields=["observations", "updated_at"])
        return {"animal_id": str(animal.id)}

    if operation_type == "CREATE_PURCHASE_REQUEST_DRAFT":
        # Hors ligne : soumise au propriétaire — jamais APPROVED hors ligne.
        from decimal import Decimal

        from apps.common.documents import next_document_number
        from apps.purchasing.models import PurchaseRequest, PurchaseRequestItem

        request = PurchaseRequest.objects.create(
            farm=farm,
            number=next_document_number(PurchaseRequest, farm, "DA"),
            category=payload.get("category", PurchaseRequest.Category.OTHER),
            status=PurchaseRequest.Status.PENDING_APPROVAL,
            notes=(payload.get("notes") or "") + " [créé hors ligne]",
            requested_by=user,
        )
        items = payload.get("items") or []
        total = Decimal("0")
        if not items:
            items = [
                {
                    "description": payload.get("description") or "Demande terrain",
                    "quantity": payload.get("quantity") or "1",
                    "unit_price_xof": payload.get("unit_price_xof") or "0",
                }
            ]
        for item in items:
            qty = Decimal(str(item.get("quantity") or 1))
            price = Decimal(str(item.get("unit_price_xof") or 0))
            line = (qty * price).quantize(Decimal("1"))
            PurchaseRequestItem.objects.create(
                farm=farm,
                request=request,
                description=item.get("description") or "Article",
                quantity=qty,
                unit=item.get("unit") or "unité",
                unit_price_xof=price,
                line_total_xof=line,
            )
            total += line
        request.total_estimated_xof = total
        request.save(update_fields=["total_estimated_xof", "updated_at"])
        return {
            "purchase_request_id": str(request.id),
            "number": request.number,
            "status": request.status,
        }

    if operation_type == "CREATE_HEALTH_RECORD":
        from datetime import date

        from apps.health.models import HealthRecord
        from apps.health.services import create_health_record

        animal_id = payload.get("animal_id")
        animal = Animal.objects.filter(farm=farm, id=animal_id).first()
        if animal is None:
            raise SyncRejected("Animal introuvable.", SyncOperation.Status.CONFLICT)
        record_type = payload.get("record_type") or HealthRecord.RecordType.OBSERVATION
        if record_type not in HealthRecord.RecordType.values:
            raise SyncRejected("Type d'acte sanitaire invalide.")
        recorded_raw = payload.get("recorded_at") or date.today().isoformat()
        recorded_at = date.fromisoformat(str(recorded_raw)[:10])
        next_raw = payload.get("next_action_at") or None
        next_action_at = date.fromisoformat(str(next_raw)[:10]) if next_raw else None
        record = create_health_record(
            farm=farm,
            user=user,
            data={
                "animal": animal,
                "record_type": record_type,
                "recorded_at": recorded_at,
                "diagnosis": payload.get("diagnosis") or "",
                "symptoms": payload.get("symptoms") or "",
                "medication": payload.get("medication") or "",
                "observations": (payload.get("observations") or "")
                + " [créé hors ligne]",
                "next_action_at": next_action_at,
            },
        )
        photos_saved = 0
        for encoded in (payload.get("photos_base64") or [])[:4]:
            from apps.health.photos import PhotoError, save_base64_photo

            try:
                save_base64_photo(record=record, encoded=encoded, user=user)
                photos_saved += 1
            except PhotoError:
                pass  # L'acte compte plus que la photo : on ne rejette pas la saisie.
        return {
            "health_record_id": str(record.id),
            "photos": photos_saved,
            "record_type": record.record_type,
            "validation_status": record.validation_status,
            "animal_id": str(animal.id),
        }

    if operation_type == "CREATE_EGG_COLLECTION":
        from datetime import date

        from apps.batches.models import AnimalBatch
        from apps.eggs.models import EggCollection
        from apps.eggs.services import confirm_egg_collection
        from apps.facilities.models import Building

        batch_id = payload.get("batch") or payload.get("batch_id")
        batch = AnimalBatch.objects.filter(farm=farm, id=batch_id).select_related(
            "species"
        ).first()
        if batch is None:
            raise SyncRejected("Lot introuvable.", SyncOperation.Status.CONFLICT)
        building = None
        building_id = payload.get("building") or payload.get("building_id")
        if building_id:
            building = Building.objects.filter(farm=farm, id=building_id).first()
            if building is None:
                raise SyncRejected("Poulailler introuvable.", SyncOperation.Status.CONFLICT)
        collected_raw = payload.get("collected_at") or date.today().isoformat()
        collected_at = date.fromisoformat(str(collected_raw)[:10])
        unit_mode = (payload.get("unit_mode") or EggCollection.UnitMode.EGG).upper()
        try:
            collection = confirm_egg_collection(
                farm=farm,
                user=user,
                collected_at=collected_at,
                batch=batch,
                quantity=payload.get("quantity"),
                broken=int(payload.get("broken") or 0),
                notes=(payload.get("notes") or "") + " [créé hors ligne]",
                building=building,
                unit_mode=unit_mode,
                trays_count=payload.get("trays_count"),
                grades=payload.get("grades"),
            )
        except ValueError as exc:
            raise SyncRejected(str(exc)) from exc
        return {
            "egg_collection_id": str(collection.id),
            "quantity": collection.quantity,
            "broken": collection.broken,
            "net_quantity": collection.net_quantity,
            "unit_mode": collection.unit_mode,
            "trays_count": collection.trays_count,
        }

    if operation_type == "CREATE_MILK_COLLECTION":
        from datetime import date
        from decimal import InvalidOperation

        from apps.batches.models import AnimalBatch
        from apps.milk.models import MilkCollection
        from apps.milk.services import record_milking
        from apps.species.models import Species

        animal = batch = None
        if payload.get("animal"):
            animal = Animal.objects.filter(farm=farm, id=payload["animal"]).first()
            if animal is None:
                raise SyncRejected("Animal introuvable.", SyncOperation.Status.CONFLICT)
        if payload.get("batch"):
            batch = AnimalBatch.objects.filter(farm=farm, id=payload["batch"]).first()
            if batch is None:
                raise SyncRejected("Lot introuvable.", SyncOperation.Status.CONFLICT)
        collected_raw = payload.get("collected_at") or date.today().isoformat()
        try:
            row = record_milking(
                farm=farm,
                user=user,
                collected_at=date.fromisoformat(str(collected_raw)[:10]),
                session=payload.get("session") or MilkCollection.Session.MORNING,
                species=Species.objects.filter(
                    code=payload.get("species_code") or ""
                ).first(),
                animal=animal,
                batch=batch,
                animals_milked=int(payload.get("animals_milked") or 0) or None,
                quantity_l=payload.get("quantity_l"),
                home_use_l=payload.get("home_use_l"),
                lost_l=payload.get("lost_l"),
                notes=(payload.get("notes") or "") + " [créé hors ligne]",
            )
        except InvalidOperation as exc:
            raise SyncRejected("Quantité invalide.") from exc
        except ValueError as exc:
            raise SyncRejected(str(exc)) from exc
        return {
            "milk_collection_id": str(row.id),
            "quantity_l": str(row.quantity_l),
            "net_l": str(row.net_l),
        }

    if operation_type == "CREATE_FEED_CONSUMPTION":
        from datetime import date
        from decimal import Decimal

        from apps.batches.models import AnimalBatch
        from apps.eggs.services import record_feed_consumption
        from apps.inventory.models import InventoryItem

        batch_id = payload.get("batch") or payload.get("batch_id")
        item_id = payload.get("item") or payload.get("item_id")
        batch = AnimalBatch.objects.filter(farm=farm, id=batch_id).first()
        item = InventoryItem.objects.filter(farm=farm, id=item_id).first()
        if batch is None:
            raise SyncRejected("Lot introuvable.", SyncOperation.Status.CONFLICT)
        if item is None:
            raise SyncRejected("Article aliment introuvable.", SyncOperation.Status.CONFLICT)
        consumed_raw = payload.get("consumed_at") or date.today().isoformat()
        consumed_at = date.fromisoformat(str(consumed_raw)[:10])
        try:
            row = record_feed_consumption(
                farm=farm,
                user=user,
                batch=batch,
                item=item,
                quantity=Decimal(str(payload.get("quantity") or "0")),
                consumed_at=consumed_at,
                notes=(payload.get("notes") or "") + " [créé hors ligne]",
            )
        except ValueError as exc:
            raise SyncRejected(str(exc)) from exc
        return {
            "feed_consumption_id": str(row.id),
            "batch_id": str(batch.id),
            "item_id": str(item.id),
            "quantity": str(row.quantity),
        }

    if operation_type == "CREATE_BATCH_EVENT":
        from datetime import date

        from apps.batches.models import AnimalBatch, BatchEvent
        from apps.batches.services import apply_batch_event

        batch_id = payload.get("batch") or payload.get("batch_id")
        batch = AnimalBatch.objects.filter(farm=farm, id=batch_id).first()
        if batch is None:
            raise SyncRejected("Lot introuvable.", SyncOperation.Status.CONFLICT)
        event_type = payload.get("event_type") or BatchEvent.EventType.DEATH
        if event_type not in BatchEvent.EventType.values:
            raise SyncRejected("Type d'événement de lot invalide.")
        event_raw = payload.get("event_date") or date.today().isoformat()
        event_date = date.fromisoformat(str(event_raw)[:10])
        try:
            qty = int(payload.get("quantity") or 0)
        except (TypeError, ValueError) as exc:
            raise SyncRejected("Quantité invalide.") from exc
        if qty == 0:
            raise SyncRejected("Quantité invalide.")
        try:
            event = apply_batch_event(
                farm=farm,
                batch=batch,
                event_type=event_type,
                quantity=qty,
                event_date=event_date,
                reason=payload.get("reason") or "",
                notes=(payload.get("notes") or "") + " [créé hors ligne]",
                user=user,
            )
        except ValueError as exc:
            raise SyncRejected(str(exc)) from exc
        batch.refresh_from_db()
        return {
            "batch_event_id": str(event.id),
            "batch_id": str(batch.id),
            "event_type": event.event_type,
            "quantity": event.quantity,
            "current_count": batch.current_count,
        }

    if operation_type == "CREATE_WEIGHT_RECORD":
        from datetime import date
        from decimal import Decimal

        from apps.livestock.models import WeightRecord

        animal_id = payload.get("animal") or payload.get("animal_id")
        animal = Animal.objects.filter(farm=farm, id=animal_id).first()
        if animal is None:
            raise SyncRejected("Animal introuvable.", SyncOperation.Status.CONFLICT)
        recorded_raw = payload.get("recorded_at") or date.today().isoformat()
        recorded_at = date.fromisoformat(str(recorded_raw)[:10])
        try:
            weight = Decimal(str(payload.get("weight_kg") or "0"))
        except Exception as exc:  # noqa: BLE001
            raise SyncRejected("Poids invalide.") from exc
        if weight <= 0:
            raise SyncRejected("Le poids doit être positif.")
        record = WeightRecord.objects.create(
            farm=farm,
            animal=animal,
            recorded_at=recorded_at,
            weight_kg=weight,
            notes=(payload.get("notes") or "") + " [créé hors ligne]",
            recorded_by=user,
        )
        return {
            "weight_record_id": str(record.id),
            "animal_id": str(animal.id),
            "weight_kg": str(record.weight_kg),
        }

    if operation_type == "CREATE_STOCK_MOVEMENT":
        from decimal import Decimal

        from django.utils.dateparse import parse_datetime

        from apps.inventory.models import InventoryItem, StockMovement
        from apps.inventory.services import apply_stock_movement

        item_id = payload.get("item") or payload.get("item_id")
        item = InventoryItem.objects.filter(farm=farm, id=item_id).first()
        if item is None:
            raise SyncRejected("Article introuvable.", SyncOperation.Status.CONFLICT)
        movement_type = payload.get("movement_type") or StockMovement.MovementType.OUT
        allowed = {
            StockMovement.MovementType.IN,
            StockMovement.MovementType.OUT,
            StockMovement.MovementType.RETURN,
            StockMovement.MovementType.ADJUSTMENT,
            StockMovement.MovementType.INVENTORY,
        }
        if movement_type not in allowed:
            raise SyncRejected("Type de mouvement de stock invalide.")
        try:
            quantity = Decimal(str(payload.get("quantity") or "0"))
        except Exception as exc:  # noqa: BLE001
            raise SyncRejected("Quantité invalide.") from exc
        if quantity == 0:
            raise SyncRejected("Quantité invalide.")
        moved_raw = payload.get("moved_at")
        moved_at = parse_datetime(str(moved_raw)) if moved_raw else timezone.now()
        try:
            movement = apply_stock_movement(
                farm=farm,
                item=item,
                movement_type=movement_type,
                quantity=quantity,
                moved_at=moved_at,
                unit_cost_xof=payload.get("unit_cost_xof"),
                reference=payload.get("reference") or "",
                reason=payload.get("reason") or "",
                notes=(payload.get("notes") or "") + " [créé hors ligne]",
                user=user,
            )
        except ValueError as exc:
            raise SyncRejected(str(exc)) from exc
        return {
            "stock_movement_id": str(movement.id),
            "item_id": str(item.id),
            "movement_type": movement.movement_type,
            "quantity": str(movement.quantity),
            "quantity_after": str(movement.quantity_after),
        }

    raise SyncRejected(f"Handler manquant pour {operation_type}")


def parse_client_datetime(value):
    if not value:
        return None
    if hasattr(value, "isoformat"):
        return value
    return parse_datetime(str(value))
