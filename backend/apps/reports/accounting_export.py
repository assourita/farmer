"""Export comptable CSV dérivé (paiements + trésorerie + factures période)."""

from __future__ import annotations

import csv
import io
from datetime import date, datetime
from decimal import Decimal

from apps.invoicing.models import Invoice
from apps.payments.models import Payment
from apps.treasury.models import FinancialTransaction

CSV_HEADERS = [
    "date",
    "piece",
    "journal",
    "libelle",
    "tiers",
    "compte_tresorerie",
    "debit_xof",
    "credit_xof",
    "reference",
    "source_type",
    "source_id",
    "facture",
]


def _as_date(farm, value: date | datetime | None) -> str:
    from apps.farms.regional import format_farm_date

    return format_farm_date(farm, value)


def _money(value: Decimal | int | str | None) -> str:
    if value is None:
        return "0"
    return str(int(Decimal(value)))


def build_accounting_rows(
    *, farm, period_start: date, period_end: date
) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []

    payments = (
        Payment.objects.filter(
            farm=farm,
            status=Payment.Status.CONFIRMED,
            paid_at__date__gte=period_start,
            paid_at__date__lte=period_end,
        )
        .select_related("partner", "cash_account")
        .prefetch_related("allocations__invoice")
        .order_by("paid_at", "reference")
    )
    for p in payments:
        invoices = ", ".join(
            a.invoice.number for a in p.allocations.all() if a.invoice_id
        )
        is_in = p.direction == Payment.Direction.INBOUND
        journal = "ENC" if is_in else "DEC"
        rows.append(
            {
                "date": _as_date(farm, p.paid_at),
                "piece": p.reference,
                "journal": journal,
                "libelle": p.notes
                or (
                    f"{'Encaissement' if is_in else 'Décaissement'} {p.get_method_display()}"
                ),
                "tiers": p.partner.name if p.partner_id else "",
                "compte_tresorerie": (
                    f"{p.cash_account.code}" if p.cash_account_id else ""
                ),
                "debit_xof": "0" if is_in else _money(p.amount_xof),
                "credit_xof": _money(p.amount_xof) if is_in else "0",
                "reference": p.reference,
                "source_type": "PAYMENT",
                "source_id": str(p.id),
                "facture": invoices,
            }
        )

    txs = (
        FinancialTransaction.objects.filter(
            farm=farm,
            occurred_at__date__gte=period_start,
            occurred_at__date__lte=period_end,
            payment__isnull=True,
        )
        .select_related("account", "counterparty_account")
        .order_by("occurred_at", "created_at")
    )
    for tx in txs:
        if tx.tx_type == FinancialTransaction.TxType.IN:
            debit, credit = "0", _money(tx.amount_xof)
            journal = "TRES"
        elif tx.tx_type == FinancialTransaction.TxType.OUT:
            debit, credit = _money(tx.amount_xof), "0"
            journal = "TRES"
        else:
            # Transfer: sortie sur le compte source
            debit, credit = _money(tx.amount_xof), "0"
            journal = "TRF"
        cp = ""
        if tx.counterparty_account_id:
            cp = f" → {tx.counterparty_account.code}"
        rows.append(
            {
                "date": _as_date(farm, tx.occurred_at),
                "piece": tx.reference or str(tx.id)[:8],
                "journal": journal,
                "libelle": tx.notes
                or tx.category
                or f"{tx.get_tx_type_display()}{cp}",
                "tiers": "",
                "compte_tresorerie": tx.account.code if tx.account_id else "",
                "debit_xof": debit,
                "credit_xof": credit,
                "reference": tx.reference,
                "source_type": "TREASURY",
                "source_id": str(tx.id),
                "facture": "",
            }
        )

    invoices = (
        Invoice.objects.filter(
            farm=farm,
            issued_at__gte=period_start,
            issued_at__lte=period_end,
        )
        .exclude(status=Invoice.Status.CANCELLED)
        .select_related("partner")
        .order_by("issued_at", "number")
    )
    for inv in invoices:
        is_customer = inv.invoice_type == Invoice.InvoiceType.CUSTOMER
        journal = "VENTES" if is_customer else "ACHATS"
        # Créance client = débit ; dette fournisseur = crédit
        if is_customer:
            debit, credit = _money(inv.total_xof), "0"
        else:
            debit, credit = "0", _money(inv.total_xof)
        rows.append(
            {
                "date": _as_date(farm, inv.issued_at),
                "piece": inv.number,
                "journal": journal,
                "libelle": inv.notes or f"Facture {inv.get_invoice_type_display()}",
                "tiers": inv.partner.name if inv.partner_id else "",
                "compte_tresorerie": "",
                "debit_xof": debit,
                "credit_xof": credit,
                "reference": inv.number,
                "source_type": "INVOICE",
                "source_id": str(inv.id),
                "facture": inv.number,
            }
        )

    rows.sort(key=lambda r: (r["date"], r["journal"], r["piece"]))
    return rows


def render_accounting_csv(
    *, farm, period_start: date, period_end: date
) -> tuple[str, bytes]:
    rows = build_accounting_rows(
        farm=farm, period_start=period_start, period_end=period_end
    )
    buffer = io.StringIO()
    # BOM + séparateur ; pour Excel FR / Mali
    writer = csv.DictWriter(
        buffer,
        fieldnames=CSV_HEADERS,
        delimiter=";",
        lineterminator="\r\n",
        extrasaction="ignore",
    )
    writer.writeheader()
    for row in rows:
        writer.writerow(row)
    content = "\ufeff" + buffer.getvalue()
    slug = getattr(farm, "slug", None) or "ferme"
    filename = (
        f"export-compta-{slug}-{period_start.isoformat()}-{period_end.isoformat()}.csv"
    )
    return filename, content.encode("utf-8")
