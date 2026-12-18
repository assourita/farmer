"""Indicateurs techniques d'élevage, références et prévisions.

Toutes les valeurs sont calculées à partir des saisies existantes (collectes
d'œufs, consommations d'aliment, événements de lot, actes sanitaires, pesées,
stocks, factures, comptes de trésorerie). Aucune table supplémentaire.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Q, Sum
from django.db.models.functions import Coalesce

# Références indicatives pour une poule pondeuse en production (climat
# sahélien) et pour l'engraissement. Une valeur hors de la plage déclenche
# une alerte.
REFERENCES = {
    "laying_rate_pct": {"min": 75.0, "label": "Taux de ponte", "unit": "%"},
    "mortality_pct_month": {"max": 1.5, "label": "Mortalité (30 j)", "unit": "%"},
    "feed_g_per_bird_day": {"min": 100.0, "max": 130.0, "label": "Aliment par sujet", "unit": "g/j"},
    "feed_conversion_egg": {"max": 2.4, "label": "Indice de consommation (kg aliment / kg d'œufs)", "unit": ""},
    "broken_pct": {"max": 3.0, "label": "Œufs cassés", "unit": "%"},
    "feed_stock_days": {"min": 7.0, "label": "Stock d'aliment", "unit": "jours"},
}
EGG_WEIGHT_KG = Decimal("0.060")
EGGS_PER_TRAY = 30


def _f(value) -> float:
    return float(value or 0)


def _round(value, digits=1):
    return None if value is None else round(float(value), digits)


def _deviation(code: str, value) -> dict | None:
    ref = REFERENCES.get(code)
    if ref is None or value is None:
        return None
    if "min" in ref and value < ref["min"]:
        return {"direction": "below", "reference": ref["min"]}
    if "max" in ref and value > ref["max"]:
        return {"direction": "above", "reference": ref["max"]}
    return None


def _alert(code: str, value, scope: str) -> dict | None:
    dev = _deviation(code, value)
    if dev is None:
        return None
    ref = REFERENCES[code]
    gap = abs(value - dev["reference"])
    severe = gap >= max(1.0, abs(dev["reference"]) * 0.2)
    word = "sous" if dev["direction"] == "below" else "au-dessus de"
    return {
        "code": code,
        "level": "critical" if severe else "warning",
        "scope": scope,
        "value": _round(value),
        "reference": dev["reference"],
        "message": (
            f"{scope} : {ref['label'].lower()} {_round(value)} {ref['unit']}"
            f" — {word} la référence ({dev['reference']} {ref['unit']})."
        ).replace("  ", " "),
    }


def _batch_metrics(batch, start: date, end: date, eggs, feed, deaths, health_cost) -> dict:
    days = (end - start).days + 1
    head = batch.current_count or 0
    dead = deaths.get(batch.id, 0)
    egg = eggs.get(batch.id, {"qty": 0, "broken": 0})
    fd = feed.get(batch.id, {"qty": Decimal("0"), "cost": Decimal("0")})
    avg_head = head + dead / 2 if head or dead else 0
    laying_rate = (
        egg["qty"] / (avg_head * days) * 100 if egg["qty"] and avg_head else None
    )
    net_eggs = max(0, egg["qty"] - egg["broken"])
    feed_kg = Decimal(fd["qty"] or 0)
    feed_g_bird_day = (
        float(feed_kg) * 1000 / (avg_head * days) if feed_kg and avg_head else None
    )
    egg_mass = Decimal(net_eggs) * EGG_WEIGHT_KG
    fcr = float(feed_kg / egg_mass) if feed_kg and egg_mass else None
    cost = Decimal(fd["cost"] or 0) + Decimal(health_cost.get(batch.id, 0) or 0)
    cost_per_egg = float(cost / net_eggs) if net_eggs and cost else None
    base = head + dead
    mortality = dead / base * 100 * (30 / days) if base else None
    broken = egg["broken"] / egg["qty"] * 100 if egg["qty"] else None
    return {
        "batch_id": str(batch.id),
        "code": batch.code,
        "name": batch.name,
        "species": batch.species.code if batch.species_id else "",
        "headcount": head,
        "is_layer": bool(egg["qty"]),
        "eggs": egg["qty"],
        "eggs_net": net_eggs,
        "deaths": dead,
        "feed_kg": _round(feed_kg, 1),
        "feed_cost_xof": int(fd["cost"] or 0),
        "health_cost_xof": int(health_cost.get(batch.id, 0) or 0),
        "laying_rate_pct": _round(laying_rate),
        "broken_pct": _round(broken),
        "feed_g_per_bird_day": _round(feed_g_bird_day, 0),
        "feed_conversion_egg": _round(fcr, 2),
        "mortality_pct_month": _round(mortality, 2),
        "cost_per_egg_xof": _round(cost_per_egg, 1),
        "cost_per_tray_xof": _round(cost_per_egg * EGGS_PER_TRAY, 0) if cost_per_egg else None,
    }


def breeding_kpis(*, farm, start: date, end: date) -> dict:
    from apps.batches.models import AnimalBatch, BatchEvent
    from apps.eggs.models import EggCollection, FeedConsumption
    from apps.health.models import HealthRecord
    from apps.livestock.models import WeightRecord

    batches = list(
        AnimalBatch.objects.filter(farm=farm, status=AnimalBatch.Status.ACTIVE)
        .select_related("species")
        .order_by("code")
    )
    eggs: dict = defaultdict(lambda: {"qty": 0, "broken": 0})
    for row in (
        EggCollection.objects.filter(farm=farm, collected_at__range=(start, end))
        .values("batch_id")
        .annotate(qty=Coalesce(Sum("quantity"), 0), broken=Coalesce(Sum("broken"), 0))
    ):
        eggs[row["batch_id"]] = {"qty": row["qty"], "broken": row["broken"]}
    feed: dict = {}
    for row in (
        FeedConsumption.objects.filter(farm=farm, consumed_at__range=(start, end))
        .values("batch_id")
        .annotate(
            qty=Coalesce(Sum("quantity"), Decimal("0")),
            cost=Coalesce(Sum("total_cost_xof"), Decimal("0")),
        )
    ):
        feed[row["batch_id"]] = row
    deaths = {
        row["batch_id"]: abs(row["qty"] or 0)
        for row in BatchEvent.objects.filter(
            farm=farm,
            event_type=BatchEvent.EventType.DEATH,
            event_date__range=(start, end),
        )
        .values("batch_id")
        .annotate(qty=Sum("quantity"))
    }
    health_cost = {
        row["batch_id"]: row["cost"]
        for row in HealthRecord.objects.filter(
            farm=farm, recorded_at__range=(start, end), batch__isnull=False
        )
        .values("batch_id")
        .annotate(cost=Coalesce(Sum("cost_xof"), Decimal("0")))
    }

    rows = [_batch_metrics(b, start, end, eggs, feed, deaths, health_cost) for b in batches]
    alerts = []
    for row in rows:
        scope = f"Lot {row['code']}"
        codes = ["mortality_pct_month"]
        if row["is_layer"]:
            codes += ["laying_rate_pct", "feed_conversion_egg", "broken_pct"]
        if row["species"] == "POULTRY":
            codes.append("feed_g_per_bird_day")
        for code in codes:
            a = _alert(code, row[code], scope)
            if a:
                alerts.append(a)

    layers = [r for r in rows if r["is_layer"]]
    days = (end - start).days + 1
    total_eggs = sum(r["eggs"] for r in layers)
    total_net = sum(r["eggs_net"] for r in layers)
    layer_head = sum(r["headcount"] + r["deaths"] / 2 for r in layers)
    layer_feed = sum(Decimal(str(r["feed_kg"] or 0)) for r in layers)
    layer_cost = sum(r["feed_cost_xof"] + r["health_cost_xof"] for r in layers)
    all_head = sum(r["headcount"] for r in rows)
    all_dead = sum(r["deaths"] for r in rows)
    egg_mass = Decimal(total_net) * EGG_WEIGHT_KG
    summary = {
        "laying_rate_pct": _round(total_eggs / (layer_head * days) * 100) if layer_head and total_eggs else None,
        "mortality_pct_month": _round(all_dead / (all_head + all_dead) * 100 * 30 / days, 2) if (all_head + all_dead) else None,
        "feed_conversion_egg": _round(float(layer_feed / egg_mass), 2) if layer_feed and egg_mass else None,
        "cost_per_egg_xof": _round(layer_cost / total_net, 1) if total_net and layer_cost else None,
        "eggs": total_eggs,
        "eggs_net": total_net,
        "deaths": all_dead,
        "headcount": all_head,
        "broken_pct": _round((total_eggs - total_net) / total_eggs * 100) if total_eggs else None,
    }
    summary["cost_per_tray_xof"] = (
        _round(summary["cost_per_egg_xof"] * EGGS_PER_TRAY, 0) if summary["cost_per_egg_xof"] else None
    )

    # Courbe journalière du taux de ponte (toutes bandes pondeuses confondues).
    per_day = {
        row["collected_at"]: row["qty"]
        for row in EggCollection.objects.filter(farm=farm, collected_at__range=(start, end))
        .values("collected_at")
        .annotate(qty=Sum("quantity"))
    }
    daily = []
    current = start
    while current <= end:
        qty = per_day.get(current, 0)
        daily.append(
            {
                "date": current.isoformat(),
                "eggs": qty,
                "laying_rate_pct": _round(qty / layer_head * 100) if layer_head else None,
            }
        )
        current += timedelta(days=1)

    # Gain moyen quotidien (animaux suivis individuellement, deux pesées ou plus).
    gains = []
    weights = defaultdict(list)
    for w in WeightRecord.objects.filter(
        farm=farm, recorded_at__range=(start - timedelta(days=60), end)
    ).order_by("recorded_at").values("animal_id", "recorded_at", "weight_kg"):
        weights[w["animal_id"]].append(w)
    for series in weights.values():
        if len(series) >= 2:
            span = (series[-1]["recorded_at"] - series[0]["recorded_at"]).days
            if span > 0:
                gains.append(_f(series[-1]["weight_kg"] - series[0]["weight_kg"]) / span)
    summary["average_daily_gain_g"] = _round(sum(gains) / len(gains) * 1000, 0) if gains else None
    summary["weighed_animals"] = len(gains)

    return {
        "period": {"from": start.isoformat(), "to": end.isoformat(), "days": days},
        "summary": summary,
        "batches": rows,
        "daily": daily,
        "alerts": alerts,
        "references": REFERENCES,
    }


def forecasts(*, farm, today: date | None = None, horizon_days: int = 30) -> dict:
    from apps.inventory.models import InventoryItem, StockMovement
    from apps.invoicing.models import Invoice
    from apps.payments.models import Payment
    from apps.treasury.models import CashAccount

    today = today or date.today()
    window = 21
    since = today - timedelta(days=window)

    # --- Stock d'aliment : jours restants au rythme des 3 dernières semaines.
    feed_items = []
    alerts = []
    usage = {
        row["item_id"]: abs(row["qty"] or 0)
        for row in StockMovement.objects.filter(
            farm=farm,
            item__category=InventoryItem.Category.FEED,
            quantity_delta__lt=0,
            moved_at__date__gt=since,
            moved_at__date__lte=today,
        )
        .values("item_id")
        .annotate(qty=Sum("quantity_delta"))
    }
    for item in InventoryItem.objects.filter(
        farm=farm, is_active=True, category=InventoryItem.Category.FEED
    ).order_by("name"):
        daily = Decimal(usage.get(item.id, 0)) / window
        on_hand = item.quantity_on_hand or Decimal("0")
        days_left = float(on_hand / daily) if daily else None
        runs_out = (today + timedelta(days=int(days_left))).isoformat() if days_left is not None else None
        feed_items.append(
            {
                "item_id": str(item.id),
                "code": item.code,
                "name": item.name,
                "unit": item.unit,
                "on_hand": _round(on_hand, 1),
                "daily_use": _round(daily, 2),
                "days_left": _round(days_left, 0),
                "runs_out_on": runs_out,
                "reorder_qty_30d": _round(max(Decimal("0"), daily * 30 - on_hand), 0),
            }
        )
        a = _alert("feed_stock_days", days_left, item.name)
        if a:
            alerts.append(a)

    # --- Trésorerie à 30 jours : solde + créances à échoir − dettes à échoir
    # + flux courants moyens (hors factures) des 30 derniers jours.
    horizon = today + timedelta(days=horizon_days)
    balance = CashAccount.objects.filter(farm=farm, is_active=True).aggregate(
        total=Coalesce(Sum("balance_xof"), Decimal("0"))
    )["total"]
    open_inv = Invoice.objects.filter(
        farm=farm,
        status__in=[Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID],
    ).filter(Q(due_at__lte=horizon) | Q(due_at__isnull=True))

    def remaining(kind):
        total = Decimal("0")
        overdue = Decimal("0")
        for inv in open_inv.filter(invoice_type=kind).only("total_xof", "amount_paid_xof", "due_at"):
            left = (inv.total_xof or 0) - (inv.amount_paid_xof or 0)
            total += left
            if inv.due_at and inv.due_at < today:
                overdue += left
        return total, overdue

    receivable, receivable_overdue = remaining(Invoice.InvoiceType.CUSTOMER)
    payable, payable_overdue = remaining(Invoice.InvoiceType.SUPPLIER)
    last30 = Payment.objects.filter(
        farm=farm,
        status=Payment.Status.CONFIRMED,
        created_at__date__gt=today - timedelta(days=30),
    )
    inflow = last30.filter(direction=Payment.Direction.INBOUND).aggregate(t=Coalesce(Sum("amount_xof"), Decimal("0")))["t"]
    outflow = last30.filter(direction=Payment.Direction.OUTBOUND).aggregate(t=Coalesce(Sum("amount_xof"), Decimal("0")))["t"]
    # Les flux passés incluent déjà des factures : on n'en garde que la moitié
    # comme tendance pour ne pas compter deux fois.
    trend = (inflow - outflow) / 2 * Decimal(horizon_days) / 30
    projected = balance + receivable - payable + trend
    # Point bas : les dettes partent avant que les créances n'arrivent.
    low_point = balance - payable + min(Decimal("0"), trend)
    cash = {
        "balance_xof": int(balance),
        "receivable_due_xof": int(receivable),
        "receivable_overdue_xof": int(receivable_overdue),
        "payable_due_xof": int(payable),
        "payable_overdue_xof": int(payable_overdue),
        "recent_inflow_xof": int(inflow),
        "recent_outflow_xof": int(outflow),
        "trend_xof": int(trend),
        "projected_xof": int(projected),
        "low_point_xof": int(low_point),
        "horizon_days": horizon_days,
    }
    if low_point < 0:
        alerts.append(
            {
                "code": "cash_low_point",
                "level": "critical",
                "scope": "Trésorerie",
                "value": int(low_point),
                "reference": 0,
                "message": (
                    "Trésorerie : si les fournisseurs sont payés avant l'arrivée des "
                    f"créances, le solde descendrait à {int(low_point):,} FCFA.".replace(",", " ")
                ),
            }
        )
    if receivable_overdue > 0:
        alerts.append(
            {
                "code": "receivable_overdue",
                "level": "warning",
                "scope": "Créances",
                "value": int(receivable_overdue),
                "reference": 0,
                "message": f"{int(receivable_overdue):,} FCFA de factures clients en retard : pensez aux relances.".replace(",", " "),
            }
        )
    return {
        "as_of": today.isoformat(),
        "feed": feed_items,
        "cash": cash,
        "alerts": alerts,
    }
