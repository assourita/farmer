"""Relances de créances et alertes de vaccination (manuelles ou planifiées)."""

from __future__ import annotations

from datetime import timedelta

from django.db.models import F, Q
from django.utils import timezone

from .backends import normalize_phone
from .messages import reminder_message, upcoming_vaccines, vaccine_message
from .models import OutboundMessage
from .services import send_message

REMINDER_COOLDOWN_DAYS = 3
VACCINE_ROLES = ("VET", "LIVESTOCK_MANAGER", "FARM_MANAGER")


def overdue_invoices(farm):
    from apps.invoicing.models import Invoice

    today = timezone.localdate()
    return (
        Invoice.objects.filter(
            farm=farm,
            invoice_type=Invoice.InvoiceType.CUSTOMER,
            status__in=[Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID],
            amount_paid_xof__lt=F("total_xof"),
        )
        .filter(Q(due_at__lt=today) | Q(due_at__isnull=True, issued_at__lt=today - timedelta(days=30)))
        .select_related("partner", "farm")
        .order_by("due_at")
    )


def recently_reminded(farm, invoice) -> bool:
    since = timezone.now() - timedelta(days=REMINDER_COOLDOWN_DAYS)
    return OutboundMessage.objects.filter(
        farm=farm, kind="reminder", reference=str(invoice.id),
        status=OutboundMessage.Status.SENT, created_at__gte=since,
    ).exists()


def send_receivable_reminders(farm, *, user=None, invoice_ids=None, force=False) -> dict:
    sent, skipped, failed = [], [], []
    qs = overdue_invoices(farm)
    if invoice_ids:
        qs = qs.filter(id__in=invoice_ids)
    for inv in qs:
        phone = inv.partner.phone if inv.partner_id else ""
        if not phone:
            skipped.append({"invoice": inv.number, "reason": "Pas de numéro client"})
            continue
        if not force and recently_reminded(farm, inv):
            skipped.append({"invoice": inv.number, "reason": f"Déjà relancée il y a moins de {REMINDER_COOLDOWN_DAYS} jours"})
            continue
        msg = send_message(
            to=phone, message=reminder_message(inv), kind="reminder",
            farm=farm, reference=str(inv.id), user=user,
        )
        (sent if msg.status == msg.Status.SENT else failed).append(
            {"invoice": inv.number, "to": msg.to, "error": msg.error}
        )
    return {"sent": sent, "skipped": skipped, "failed": failed}


def vaccine_recipients(farm) -> list[str]:
    from apps.farms.models import FarmMembership

    phones = []
    for m in FarmMembership.objects.filter(
        Q(role__code__in=VACCINE_ROLES) | Q(roles__code__in=VACCINE_ROLES),
        farm=farm, is_active=True,
    ).select_related("user").distinct():
        if m.user.phone and m.user.phone not in phones:
            phones.append(m.user.phone)
    return phones


def send_vaccine_alerts(farm, *, user=None, days: int = 2) -> dict:
    items = upcoming_vaccines(farm, days=days)
    if not items:
        return {"items": 0, "sent": [], "failed": []}
    today = timezone.localdate().isoformat()
    text = vaccine_message(farm, items)
    sent, failed = [], []
    for phone in vaccine_recipients(farm):
        already = OutboundMessage.objects.filter(
            farm=farm, kind="vaccine", reference=today, to=normalize_phone(phone),
            status=OutboundMessage.Status.SENT,
        ).exists()
        if already:
            continue
        msg = send_message(to=phone, message=text, kind="vaccine", farm=farm, reference=today, user=user)
        (sent if msg.status == msg.Status.SENT else failed).append({"to": msg.to, "error": msg.error})
    return {"items": len(items), "sent": sent, "failed": failed}
