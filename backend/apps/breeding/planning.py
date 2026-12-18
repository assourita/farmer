"""Génération du plan d'élevage d'un lot."""

from datetime import date, timedelta

from django.db import transaction

from apps.health.models import VaccinationProtocol

from .models import PlannedAction
from .templates import template_for

# Une action dépassée de plus de quelques jours à la création n'est pas reprise
# (lot acheté adulte, par exemple).
GRACE_DAYS = 3
MAX_PROTOCOL_REPEATS = 4


def _protocol_steps(batch):
    qs = VaccinationProtocol.objects.filter(
        farm=batch.farm,
        is_active=True,
        applies_to__in=(VaccinationProtocol.AppliesTo.BATCH, VaccinationProtocol.AppliesTo.BOTH),
    )
    qs = qs.filter(species=batch.species) | qs.filter(species__isnull=True)
    for p in qs.distinct():
        first = p.first_due_days or 0
        for i in range(MAX_PROTOCOL_REPEATS):
            day = first + i * (p.interval_days or 0)
            yield p, day
            if not p.interval_days:
                break


@transaction.atomic
def generate_plan(batch, *, today: date | None = None, replace: bool = False) -> list[PlannedAction]:
    """Crée les actions du lot à partir du modèle de l'espèce et des protocoles."""
    today = today or date.today()
    start = batch.formed_at or today
    if replace:
        batch.planned_actions.filter(
            status=PlannedAction.Status.PENDING,
            source__in=(PlannedAction.Source.TEMPLATE, PlannedAction.Source.PROTOCOL),
        ).delete()
    existing = set(batch.planned_actions.values_list("label", "due_date"))
    floor = today - timedelta(days=GRACE_DAYS)
    rows = []

    def add(kind, label, day, source, protocol=None):
        due = start + timedelta(days=day)
        if due < floor or (label, due) in existing:
            return
        existing.add((label, due))
        rows.append(
            PlannedAction(
                farm=batch.farm, batch=batch, kind=kind, label=label,
                due_date=due, source=source, protocol=protocol,
            )
        )

    for kind, label, day in template_for(batch):
        add(kind, label, day, PlannedAction.Source.TEMPLATE)
    for protocol, day in _protocol_steps(batch):
        add(PlannedAction.Kind.VACCINE, protocol.name, day, PlannedAction.Source.PROTOCOL, protocol)
    return PlannedAction.objects.bulk_create(rows)
