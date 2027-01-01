"""Assemblage du dossier de traçabilité (origine, santé, ventes, livraisons)."""

from __future__ import annotations

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.services import log_action
from apps.batches.models import AnimalBatch, BatchEvent
from apps.common.documents import next_document_number
from apps.deliveries.models import DeliveryNote
from apps.health.models import HealthRecord
from apps.livestock.models import Animal
from apps.movements.models import AnimalMovement
from apps.sales.models import SalesOrderItem
from apps.traceability.models import TraceCertificate


def _event(date, kind: str, title: str, detail: str = "", ref: str = "") -> dict:
    return {
        "date": date.isoformat() if hasattr(date, "isoformat") else str(date),
        "kind": kind,
        "title": title,
        "detail": detail or "",
        "ref": ref or "",
    }


def build_animal_dossier(*, farm, animal: Animal) -> dict:
    events: list[dict] = []

    origin_bits = [animal.origin] if animal.origin else []
    if animal.acquisition_date:
        origin_bits.append(f"acquis le {animal.acquisition_date}")
    events.append(
        _event(
            animal.birth_date or animal.acquisition_date or animal.created_at.date(),
            "ORIGIN",
            "Origine / naissance",
            " · ".join(origin_bits) or "Origine non renseignée",
            animal.internal_id,
        )
    )

    for mv in AnimalMovement.objects.filter(farm=farm, animal=animal).order_by(
        "moved_at"
    )[:50]:
        moved = mv.moved_at.date() if hasattr(mv.moved_at, "date") else mv.moved_at
        detail = f"{mv.origin or '—'} → {mv.destination or '—'}"
        if mv.reason or mv.comment:
            detail = f"{detail} · {mv.reason or mv.comment}"
        events.append(
            _event(
                moved,
                "MOVEMENT",
                mv.get_movement_type_display(),
                detail,
                str(mv.id),
            )
        )

    for hr in (
        HealthRecord.objects.filter(farm=farm, animal=animal)
        .exclude(validation_status=HealthRecord.ValidationStatus.REJECTED)
        .order_by("recorded_at")[:80]
    ):
        events.append(
            _event(
                hr.recorded_at,
                "HEALTH",
                hr.get_record_type_display(),
                hr.diagnosis or hr.medication or hr.observations or "",
                str(hr.id),
            )
        )

    sales_items = (
        SalesOrderItem.objects.filter(farm=farm, animal=animal)
        .select_related("order", "order__customer")
        .order_by("order__ordered_at")
    )
    for item in sales_items:
        order = item.order
        events.append(
            _event(
                order.ordered_at,
                "SALE",
                f"Vente {order.number}",
                f"Client {order.customer.name} · {item.description} · {item.quantity_ordered} {item.unit}",
                order.number,
            )
        )
        for dn in DeliveryNote.objects.filter(
            farm=farm, sales_order=order
        ).exclude(status=DeliveryNote.Status.CANCELLED):
            events.append(
                _event(
                    dn.delivered_at,
                    "DELIVERY",
                    f"Livraison {dn.number}",
                    f"Commande {order.number}",
                    dn.number,
                )
            )

    events.sort(key=lambda e: e["date"])
    species_name = animal.species.name if animal.species_id else ""
    return {
        "subject_type": "ANIMAL",
        "animal_id": str(animal.id),
        "batch_id": None,
        "label": animal.tag_number or animal.internal_id,
        "internal_id": animal.internal_id,
        "tag_number": animal.tag_number or "",
        "species": species_name,
        "status": animal.status,
        "origin": animal.origin or "",
        "birth_date": animal.birth_date.isoformat() if animal.birth_date else None,
        "acquisition_date": (
            animal.acquisition_date.isoformat() if animal.acquisition_date else None
        ),
        "events": events,
        "sales_order_ids": [str(i.order_id) for i in sales_items],
    }


def build_batch_dossier(*, farm, batch: AnimalBatch) -> dict:
    events: list[dict] = []
    events.append(
        _event(
            batch.formed_at,
            "ORIGIN",
            "Formation du lot",
            batch.origin or f"Effectif initial {batch.initial_count}",
            batch.code,
        )
    )

    for ev in BatchEvent.objects.filter(farm=farm, batch=batch).order_by("event_date")[
        :80
    ]:
        events.append(
            _event(
                ev.event_date,
                "BATCH_EVENT",
                ev.get_event_type_display()
                if hasattr(ev, "get_event_type_display")
                else ev.event_type,
                f"Qté {ev.quantity}"
                + (f" · {ev.reason or ev.notes}" if (ev.reason or ev.notes) else ""),
                str(ev.id),
            )
        )

    for hr in (
        HealthRecord.objects.filter(farm=farm, batch=batch)
        .exclude(validation_status=HealthRecord.ValidationStatus.REJECTED)
        .order_by("recorded_at")[:80]
    ):
        events.append(
            _event(
                hr.recorded_at,
                "HEALTH",
                hr.get_record_type_display(),
                hr.diagnosis or hr.medication or hr.observations or "",
                str(hr.id),
            )
        )

    sales_items = (
        SalesOrderItem.objects.filter(farm=farm, batch=batch)
        .select_related("order", "order__customer")
        .order_by("order__ordered_at")
    )
    for item in sales_items:
        order = item.order
        events.append(
            _event(
                order.ordered_at,
                "SALE",
                f"Vente {order.number}",
                f"Client {order.customer.name} · {item.description}",
                order.number,
            )
        )
        for dn in DeliveryNote.objects.filter(
            farm=farm, sales_order=order
        ).exclude(status=DeliveryNote.Status.CANCELLED):
            events.append(
                _event(
                    dn.delivered_at,
                    "DELIVERY",
                    f"Livraison {dn.number}",
                    f"Commande {order.number}",
                    dn.number,
                )
            )

    events.sort(key=lambda e: e["date"])
    return {
        "subject_type": "BATCH",
        "animal_id": None,
        "batch_id": str(batch.id),
        "label": f"{batch.code} — {batch.name}",
        "code": batch.code,
        "name": batch.name,
        "species": batch.species.name if batch.species_id else "",
        "status": batch.status,
        "origin": batch.origin or "",
        "formed_at": batch.formed_at.isoformat(),
        "current_count": batch.current_count,
        "events": events,
        "sales_order_ids": [str(i.order_id) for i in sales_items],
    }


def build_trace_dossier(*, farm, animal=None, batch=None) -> dict:
    if animal is not None:
        if animal.farm_id != farm.id:
            raise ValueError("Animal hors ferme.")
        return build_animal_dossier(farm=farm, animal=animal)
    if batch is not None:
        if batch.farm_id != farm.id:
            raise ValueError("Lot hors ferme.")
        return build_batch_dossier(farm=farm, batch=batch)
    raise ValueError("Indiquez un animal ou un lot.")


def lookup_subjects(*, farm, query: str) -> dict:
    q = (query or "").strip()
    # Une poule ne se cherche pas seule : elle se retrouve par son lot.
    animals = (
        Animal.objects.filter(farm=farm)
        .exclude(species__code="POULTRY")
        .select_related("species")
    )
    batches = AnimalBatch.objects.filter(farm=farm).select_related("species")
    if q:
        animals = animals.filter(
            Q(internal_id__icontains=q)
            | Q(tag_number__icontains=q)
            | Q(name__icontains=q)
        )
        batches = batches.filter(Q(code__icontains=q) | Q(name__icontains=q))
    return {
        "animals": [
            {
                "id": str(a.id),
                "label": a.tag_number or a.internal_id,
                "internal_id": a.internal_id,
                "species": a.species.name if a.species_id else "",
                "origin": a.origin or "",
                "status": a.status,
            }
            for a in animals[:25]
        ],
        "batches": [
            {
                "id": str(b.id),
                "label": f"{b.code} — {b.name}",
                "code": b.code,
                "species": b.species.name if b.species_id else "",
                "origin": b.origin or "",
                "status": b.status,
            }
            for b in batches[:25]
        ],
    }


@transaction.atomic
def issue_certificate(
    *,
    farm,
    user,
    animal=None,
    batch=None,
    customer=None,
    sales_order=None,
    notes: str = "",
    issued_at=None,
) -> TraceCertificate:
    dossier = build_trace_dossier(farm=farm, animal=animal, batch=batch)
    when = issued_at or timezone.localdate()
    number = next_document_number(TraceCertificate, farm, "TRC")
    cert = TraceCertificate.objects.create(
        farm=farm,
        number=number,
        animal=animal,
        batch=batch,
        customer=customer,
        sales_order=sales_order,
        issued_at=when,
        notes=notes or "",
        snapshot=dossier,
        issued_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="ISSUE",
        entity_type="TraceCertificate",
        entity_id=str(cert.id),
        new_value={"number": number, "subject": dossier.get("label")},
    )
    return cert
