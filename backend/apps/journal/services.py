"""Enregistrement, validation et correction des rapports journaliers."""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action

from .models import DailyReport, DailyReportChange
from .parser import main_activity, parse_report


@transaction.atomic
def record_report(
    *, farm, user, content, reporter_name="", employee=None, reported_at=None,
    activity="", source="", photo=None,
) -> DailyReport:
    content = (content or "").strip()
    if not content:
        raise ValueError("Écrivez ou collez le rapport de l'employé.")
    if employee is not None and employee.farm_id != farm.id:
        raise ValueError("Employé hors ferme.")
    name = (reporter_name or "").strip() or (str(employee) if employee else "")
    if not name:
        raise ValueError("Indiquez l'employé qui a transmis l'information.")
    now = timezone.now()
    if reported_at and reported_at > now + timedelta(minutes=10):
        raise ValueError("Le rapport ne peut pas être daté dans le futur.")
    report = DailyReport(
        farm=farm,
        entered_by=user,
        content=content,
        reporter_name=name[:150],
        employee=employee,
        reported_at=reported_at or now,
        activity=activity or main_activity(parse_report(content)),
        source=source or DailyReport.Source.WHATSAPP,
    )
    if photo is not None:
        report.photo.save(photo.name, photo, save=False)
    report.save()
    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="DailyReport",
        entity_id=str(report.id),
        new_value={"reporter": report.reporter_name, "activity": report.activity},
    )
    return report


@transaction.atomic
def check_report(*, report: DailyReport, user, content=None, note="") -> DailyReport:
    """Valide le rapport tel quel, ou le corrige si le texte change."""
    report = DailyReport.objects.select_for_update().get(pk=report.pk)
    new = (content if content is not None else report.content).strip()
    if not new:
        raise ValueError("Le rapport ne peut pas être vide.")
    changed = new != report.content
    if not changed and report.status != DailyReport.Status.TO_CHECK:
        return report
    status = DailyReport.Status.CORRECTED if changed else DailyReport.Status.VALIDATED
    DailyReportChange.objects.create(
        report=report,
        user=user,
        status=status,
        previous_content=report.content if changed else "",
        note=(note or "")[:255],
    )
    old = report.content
    report.content = new
    report.status = status
    report.checked_by = user
    report.checked_at = timezone.now()
    report.save()
    log_action(
        user=user,
        farm=report.farm,
        action="UPDATE" if changed else "VALIDATE",
        entity_type="DailyReport",
        entity_id=str(report.id),
        old_value={"content": old} if changed else None,
        new_value={"status": status, "note": note or ""},
    )
    return report


@transaction.atomic
def mark_recorded(*, report: DailyReport, user, codes: list[str]) -> DailyReport:
    """Coche les lignes du rapport une fois reportées dans leur module."""
    report = DailyReport.objects.select_for_update().get(pk=report.pk)
    known = {row["code"] for row in parse_report(report.content)}
    done = [code for code in codes if code in known]
    if not done:
        raise ValueError("Cette ligne ne figure pas dans le rapport.")
    report.recorded = [*report.recorded, *(c for c in done if c not in report.recorded)]
    report.save(update_fields=["recorded", "updated_at"])
    return report
