"""Prix de revient en temps réel d'un lot et prix de vente minimum conseillé."""

from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum
from django.db.models.functions import Coalesce

from apps.batches.models import AnimalBatch
from apps.eggs.models import EggCollection, FeedConsumption
from apps.health.models import HealthRecord

from .models import BatchEconomics

ZERO = Decimal("0")


def _sum(qs, field):
    return qs.aggregate(v=Coalesce(Sum(field), ZERO))["v"] or ZERO


def _round(value: Decimal, step: int = 1) -> int:
    """Arrondi à l'unité (ou au multiple de `step`) supérieur pour un prix de vente."""
    if step <= 1:
        return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    q = (value / step).to_integral_value(rounding="ROUND_CEILING")
    return int(q * step)


def batch_cost(batch: AnimalBatch) -> dict:
    econ = BatchEconomics.objects.filter(batch=batch).first()
    acquisition = Decimal(econ.acquisition_cost_xof) if econ else ZERO
    other = Decimal(econ.other_costs_xof) if econ else ZERO
    margin = Decimal(econ.target_margin_pct) if econ else Decimal("20")

    feed = _sum(FeedConsumption.objects.filter(batch=batch), "total_cost_xof")
    feed_kg = _sum(FeedConsumption.objects.filter(batch=batch), "quantity")
    health = _sum(HealthRecord.objects.filter(batch=batch), "cost_xof")
    total = acquisition + feed + health + other

    heads = batch.current_count or 0
    per_head = total / heads if heads else None
    min_price_head = per_head * (1 + margin / 100) if per_head is not None else None

    is_layer = getattr(batch.species, "code", "") == "POULTRY"
    eggs = 0
    per_egg = min_price_tray = None
    if is_layer:
        agg = EggCollection.objects.filter(batch=batch).aggregate(
            q=Coalesce(Sum("quantity"), 0), b=Coalesce(Sum("broken"), 0)
        )
        eggs = max((agg["q"] or 0) - (agg["b"] or 0), 0)
        # Pour les œufs, l'achat des poules s'amortit sur la ponte : on ne compte
        # que l'aliment, les soins et les frais divers.
        running = feed + health + other
        if eggs:
            per_egg = running / eggs
            min_price_tray = per_egg * 30 * (1 + margin / 100)

    return {
        "batch": str(batch.id),
        "code": batch.code,
        "name": batch.name,
        "species": getattr(batch.species, "name", ""),
        "species_code": getattr(batch.species, "code", ""),
        "heads": heads,
        "costs": {
            "acquisition_xof": int(acquisition),
            "feed_xof": int(feed),
            "health_xof": int(health),
            "other_xof": int(other),
            "total_xof": int(total),
        },
        "feed_kg": float(feed_kg),
        "target_margin_pct": float(margin),
        "cost_per_head_xof": _round(per_head) if per_head is not None else None,
        "min_price_per_head_xof": _round(min_price_head, 50) if min_price_head is not None else None,
        "net_eggs": eggs,
        "cost_per_egg_xof": float(per_egg.quantize(Decimal("0.1"))) if per_egg is not None else None,
        "min_price_per_tray_xof": _round(min_price_tray, 25) if min_price_tray is not None else None,
        "has_acquisition_cost": bool(econ and econ.acquisition_cost_xof),
    }


def farm_costs(farm) -> list[dict]:
    batches = (
        AnimalBatch.objects.filter(farm=farm, status=AnimalBatch.Status.ACTIVE)
        .select_related("species", "breed")
        .order_by("code")
    )
    return [batch_cost(b) for b in batches]
