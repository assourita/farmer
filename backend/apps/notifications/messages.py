"""Textes et liens des messages WhatsApp / SMS envoyés aux clients et à l'équipe."""

from __future__ import annotations

import os
from datetime import date, timedelta
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.utils import timezone

SHARE_SALT = "farm-manager.invoice-share"
SHARE_MAX_AGE = 60 * 24 * 3600


def fmt_xof(value) -> str:
    return f"{int(value or 0):,}".replace(",", " ") + " FCFA"


def api_base_url() -> str:
    return os.getenv("PUBLIC_API_URL", "").rstrip("/") or (
        os.getenv("RENDER_EXTERNAL_URL", "").rstrip("/")
        or ("http://127.0.0.1:8000" if settings.DEBUG else "https://farmer-api-556r.onrender.com")
    )


def invoice_share_token(invoice) -> str:
    return signing.dumps({"i": str(invoice.id)}, salt=SHARE_SALT, compress=True)


def invoice_from_share_token(token: str):
    from apps.invoicing.models import Invoice

    try:
        data = signing.loads(token, salt=SHARE_SALT, max_age=SHARE_MAX_AGE)
    except signing.BadSignature:
        return None
    return Invoice.objects.select_related("farm", "partner").prefetch_related("items").filter(
        id=data.get("i")
    ).exclude(status=Invoice.Status.CANCELLED).first()


def invoice_pdf_link(invoice) -> str:
    return f"{api_base_url()}/api/reports/invoices/shared/{invoice_share_token(invoice)}/"


def whatsapp_link(phone: str, message: str) -> str:
    from .backends import normalize_phone

    digits = normalize_phone(phone)
    return f"https://wa.me/{digits}?text={quote(message)}" if digits else ""


def invoice_message(invoice, *, receipt: bool = False) -> str:
    left = (invoice.total_xof or 0) - (invoice.amount_paid_xof or 0)
    name = invoice.partner.name if invoice.partner_id else "cher client"
    link = invoice_pdf_link(invoice)
    if receipt or left <= 0:
        head = f"Bonjour {name}, merci pour votre paiement. Reçu de la facture {invoice.number}"
        body = f" : {fmt_xof(invoice.amount_paid_xof)} réglés."
    else:
        head = f"Bonjour {name}, voici votre facture {invoice.number}"
        due = f", à régler avant le {invoice.due_at:%d/%m/%Y}" if invoice.due_at else ""
        body = f" d'un montant de {fmt_xof(invoice.total_xof)} (reste {fmt_xof(left)}{due})."
    return f"{head}{body}\nDocument : {link}\n— {invoice.farm.name}"


METHOD_LABELS = {
    "CASH": "espèces",
    "MOBILE_MONEY": "Mobile Money",
    "ORANGE_MONEY": "Orange Money",
    "WAVE": "Wave",
    "MOOV_MONEY": "Moov Money",
    "BANK": "virement",
    "CHECK": "chèque",
}


def _payment_methods(farm) -> str:
    try:
        codes = farm.settings.payment_methods or []
    except Exception:  # noqa: BLE001 — réglages absents
        return ""
    if not isinstance(codes, list):
        return ""
    return ", ".join(METHOD_LABELS.get(str(c), str(c).lower()) for c in codes)


def reminder_message(invoice) -> str:
    left = (invoice.total_xof or 0) - (invoice.amount_paid_xof or 0)
    name = invoice.partner.name if invoice.partner_id else "cher client"
    late = ""
    if invoice.due_at:
        days = (timezone.localdate() - invoice.due_at).days
        late = f" (échue depuis {days} jour{'s' if days > 1 else ''})" if days > 0 else f" (échéance le {invoice.due_at:%d/%m/%Y})"
    methods = _payment_methods(invoice.farm)
    pay = f" Paiement possible par {methods}." if methods else ""
    return (
        f"Bonjour {name}, sauf erreur de notre part, la facture {invoice.number}"
        f" présente un reste à payer de {fmt_xof(left)}{late}.{pay}"
        f"\nDocument : {invoice_pdf_link(invoice)}\nMerci. — {invoice.farm.name}"
    )


def vaccine_message(farm, items: list[dict]) -> str:
    lines = [f"[{farm.name}] Vaccinations / soins à prévoir :"]
    for item in items[:8]:
        due = date.fromisoformat(item["due_date"])
        when = "EN RETARD" if item.get("overdue") else f"le {due:%d/%m}"
        target = item.get("batch_label") or item.get("animal_label") or "élevage"
        lines.append(f"• {item['label']} — {target} — {when}")
    if len(items) > 8:
        lines.append(f"… et {len(items) - 8} autre(s) dans l'application.")
    return "\n".join(lines)


def upcoming_vaccines(farm, days: int = 2) -> list[dict]:
    from apps.health.calendar_services import compute_vaccination_calendar

    today = timezone.localdate()
    return compute_vaccination_calendar(
        farm=farm, date_from=today - timedelta(days=14), date_to=today + timedelta(days=days)
    )
