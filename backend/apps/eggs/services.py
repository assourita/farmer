"""Collecte d'œufs, KPI avicole, consommation aliment."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Avg, Sum
from django.db.models.functions import Coalesce

from apps.audit.services import log_action
from apps.batches.models import AnimalBatch, BatchEvent
from apps.catalog.models import Product
from apps.farms.models import FarmSettings
from apps.inventory.models import InventoryItem, StockMovement
from apps.inventory.services import apply_stock_movement
from apps.species.models import Species

from .models import DEFAULT_EGGS_PER_TRAY, EggCollection, FeedConsumption

EGGS_ITEM_CODE = "OEUFS"
EGGS_PRODUCT_CODE = "OEUFS"
# Prix vente indicatif Mali (FCFA / œuf) si non renseigné — ~ plateau 3000 / 30.
DEFAULT_EGG_SALE_PRICE_XOF = Decimal("100")
VALID_GRADES = ("S", "M", "L", "XL", "REJECT")


def eggs_per_tray_for_farm(farm) -> int:
    try:
        settings = farm.settings
        return max(1, int(settings.eggs_per_tray or DEFAULT_EGGS_PER_TRAY))
    except FarmSettings.DoesNotExist:
        FarmSettings.objects.get_or_create(
            farm=farm, defaults={"eggs_per_tray": DEFAULT_EGGS_PER_TRAY}
        )
        return DEFAULT_EGGS_PER_TRAY


def ensure_eggs_stock_and_product(*, farm):
    """Crée (si besoin) l'article stock + produit catalogue Œufs pour la ferme."""
    item, _ = InventoryItem.objects.get_or_create(
        farm=farm,
        code=EGGS_ITEM_CODE,
        defaults={
            "name": "Œufs",
            "category": InventoryItem.Category.AGRICULTURAL,
            "unit": "œuf",
            "quantity_on_hand": Decimal("0"),
            "alert_threshold": Decimal("0"),
            "is_active": True,
            "notes": "Stock d’œufs issu des collectes pondeuses.",
        },
    )
    if item.unit != "œuf":
        item.unit = "œuf"
        item.save(update_fields=["unit", "updated_at"])

    poultry = Species.objects.filter(code=Species.Code.POULTRY).first()
    product, _created = Product.objects.get_or_create(
        farm=farm,
        code=EGGS_PRODUCT_CODE,
        defaults={
            "name": "Œufs",
            "product_type": Product.ProductType.EGGS,
            "unit": "œuf",
            "track_stock": True,
            "inventory_item": item,
            "species": poultry,
            "is_active": True,
            "sale_price_xof": DEFAULT_EGG_SALE_PRICE_XOF,
            "purchase_price_xof": Decimal("0"),
        },
    )
    updated = False
    if product.inventory_item_id != item.id:
        product.inventory_item = item
        updated = True
    if not product.track_stock:
        product.track_stock = True
        updated = True
    if product.product_type != Product.ProductType.EGGS:
        product.product_type = Product.ProductType.EGGS
        updated = True
    if not product.sale_price_xof or product.sale_price_xof <= 0:
        product.sale_price_xof = DEFAULT_EGG_SALE_PRICE_XOF
        updated = True
    if updated:
        product.save()
    return item, product


def _normalize_grades(grades) -> dict:
    if not grades:
        return {}
    if not isinstance(grades, dict):
        raise ValueError("Les calibres doivent être un objet {S,M,L,XL,REJECT}.")
    out = {}
    for key, raw in grades.items():
        code = str(key).upper().strip()
        if code not in VALID_GRADES:
            raise ValueError(f"Calibre inconnu : {key}. Valeurs : {', '.join(VALID_GRADES)}.")
        qty = int(raw or 0)
        if qty < 0:
            raise ValueError("Quantité de calibre invalide.")
        if qty:
            out[code] = qty
    return out


def resolve_collection_quantity(
    *,
    farm,
    unit_mode: str,
    quantity: int | None,
    trays_count: int | None,
) -> tuple[str, int | None, int]:
    """Retourne (unit_mode, trays_count, quantity_en_oeufs)."""
    mode = (unit_mode or EggCollection.UnitMode.EGG).upper()
    if mode not in EggCollection.UnitMode.values:
        mode = EggCollection.UnitMode.EGG
    ept = eggs_per_tray_for_farm(farm)
    if mode == EggCollection.UnitMode.TRAY:
        trays = int(trays_count or 0)
        if trays <= 0:
            raise ValueError("Indiquez le nombre de plateaux.")
        return mode, trays, trays * ept
    qty = int(quantity or 0)
    if qty < 0:
        raise ValueError("Quantité invalide.")
    return mode, None, qty


@transaction.atomic
def confirm_egg_collection(
    *,
    farm,
    user,
    collected_at: date,
    batch: AnimalBatch,
    quantity: int | None = None,
    broken: int = 0,
    notes: str = "",
    building=None,
    unit_mode: str = EggCollection.UnitMode.EGG,
    trays_count: int | None = None,
    grades=None,
) -> EggCollection:
    if batch.farm_id != farm.id:
        raise ValueError("Le lot n’appartient pas à cette ferme.")
    if batch.species.code != Species.Code.POULTRY:
        raise ValueError("La collecte d’œufs nécessite un lot de volailles.")

    mode, trays, qty_eggs = resolve_collection_quantity(
        farm=farm,
        unit_mode=unit_mode,
        quantity=quantity,
        trays_count=trays_count,
    )
    broken = int(broken or 0)
    if broken < 0:
        raise ValueError("Quantités invalides.")
    if broken > qty_eggs:
        raise ValueError("Les œufs cassés ne peuvent pas dépasser la collecte.")

    grades_norm = _normalize_grades(grades)
    if grades_norm:
        grade_sum = sum(grades_norm.values())
        # Cassés + calibres peuvent expliquer le brut ; REJECT est un calibre rebut
        # On exige : sum(grades) + broken == quantity  OU sum(grades) == quantity
        # (si broken déjà inclus dans REJECT).
        if grade_sum + broken != qty_eggs and grade_sum != qty_eggs:
            raise ValueError(
                f"La somme des calibres ({grade_sum}) + cassés ({broken}) "
                f"doit égaler la collecte ({qty_eggs}), "
                f"ou les calibres seuls doivent totaliser {qty_eggs}."
            )

    net = qty_eggs - broken
    item, _product = ensure_eggs_stock_and_product(farm=farm)

    movement = None
    if net > 0:
        movement = apply_stock_movement(
            farm=farm,
            item=item,
            movement_type=StockMovement.MovementType.IN,
            quantity=Decimal(net),
            reference=f"COLLECTE-{collected_at.isoformat()}",
            reason="Collecte d’œufs",
            notes=notes or f"Lot {batch.code}",
            user=user,
        )

    collection = EggCollection.objects.create(
        farm=farm,
        collected_at=collected_at,
        batch=batch,
        building=building or batch.building,
        unit_mode=mode,
        trays_count=trays,
        quantity=qty_eggs,
        broken=broken,
        grades=grades_norm,
        notes=notes or "",
        stock_movement=movement,
        created_by=user,
    )

    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="EggCollection",
        entity_id=str(collection.id),
        new_value={
            "collected_at": collected_at.isoformat(),
            "batch": str(batch.id),
            "unit_mode": mode,
            "trays_count": trays,
            "quantity": qty_eggs,
            "broken": broken,
            "grades": grades_norm,
            "net": net,
        },
    )
    return collection


@transaction.atomic
def record_feed_consumption(
    *,
    farm,
    user,
    batch: AnimalBatch,
    item: InventoryItem,
    quantity: Decimal,
    consumed_at: date,
    notes: str = "",
) -> FeedConsumption:
    if batch.farm_id != farm.id:
        raise ValueError("Le lot n’appartient pas à cette ferme.")
    if item.farm_id != farm.id:
        raise ValueError("L’article n’appartient pas à cette ferme.")
    if item.category != InventoryItem.Category.FEED:
        raise ValueError("Seuls les articles de catégorie Aliments (FEED) sont acceptés.")
    qty = Decimal(quantity)
    if qty <= 0:
        raise ValueError("La quantité doit être positive.")

    unit_cost = item.indicative_purchase_price
    movement = apply_stock_movement(
        farm=farm,
        item=item,
        movement_type=StockMovement.MovementType.OUT,
        quantity=qty,
        unit_cost_xof=unit_cost,
        reference=f"FEED-{batch.code}-{consumed_at.isoformat()}",
        reason="Consommation aliment (lot)",
        notes=notes or f"Lot {batch.code}",
        user=user,
    )
    # Recharger le coût effectif du mouvement (héritage PMP éventuel)
    effective_unit = movement.unit_cost_xof
    total_cost = None
    if effective_unit is not None:
        total_cost = (qty * Decimal(effective_unit)).quantize(Decimal("1"))
    row = FeedConsumption.objects.create(
        farm=farm,
        batch=batch,
        item=item,
        quantity=qty,
        unit_cost_xof=effective_unit,
        total_cost_xof=total_cost,
        consumed_at=consumed_at,
        notes=notes or "",
        stock_movement=movement,
        created_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="FeedConsumption",
        entity_id=str(row.id),
        new_value={
            "batch": str(batch.id),
            "item": str(item.id),
            "quantity": str(qty),
            "unit_cost_xof": str(effective_unit) if effective_unit is not None else None,
            "total_cost_xof": str(total_cost) if total_cost is not None else None,
            "consumed_at": consumed_at.isoformat(),
        },
    )
    return row


def poultry_kpi(
    *,
    farm,
    date_from: date | None = None,
    date_to: date | None = None,
    batch_id: str | None = None,
) -> dict:
    today = date.today()
    date_to = date_to or today
    date_from = date_from or (date_to - timedelta(days=6))
    if date_from > date_to:
        date_from, date_to = date_to, date_from

    collections = EggCollection.objects.filter(
        farm=farm,
        collected_at__gte=date_from,
        collected_at__lte=date_to,
        batch__species__code=Species.Code.POULTRY,
    ).select_related("batch")
    if batch_id:
        collections = collections.filter(batch_id=batch_id)

    agg = collections.aggregate(
        eggs_gross=Coalesce(Sum("quantity"), 0),
        eggs_broken=Coalesce(Sum("broken"), 0),
    )
    gross = int(agg["eggs_gross"] or 0)
    broken = int(agg["eggs_broken"] or 0)
    net = max(0, gross - broken)

    # Taux de ponte : moyenne des (net_jour / effectif) par collecte avec effectif > 0
    lay_rates = []
    for c in collections:
        heads = int(c.batch.current_count or 0)
        if heads > 0:
            lay_rates.append((c.net_quantity / heads) * 100)
    lay_rate_avg = round(sum(lay_rates) / len(lay_rates), 2) if lay_rates else None

    deaths_qs = BatchEvent.objects.filter(
        farm=farm,
        event_type=BatchEvent.EventType.DEATH,
        event_date__gte=date_from,
        event_date__lte=date_to,
        batch__species__code=Species.Code.POULTRY,
    )
    if batch_id:
        deaths_qs = deaths_qs.filter(batch_id=batch_id)
    # quantity sur DEATH est souvent négatif ou positif selon convention — prendre abs
    death_qty = 0
    for ev in deaths_qs:
        death_qty += abs(int(ev.quantity or 0))

    feed_qs = FeedConsumption.objects.filter(
        farm=farm,
        consumed_at__gte=date_from,
        consumed_at__lte=date_to,
    )
    if batch_id:
        feed_qs = feed_qs.filter(batch_id=batch_id)
    feed_agg = feed_qs.aggregate(
        total=Coalesce(Sum("quantity"), Decimal("0")),
        cost=Coalesce(Sum("total_cost_xof"), Decimal("0")),
    )
    feed_total = feed_agg["total"] or Decimal("0")
    feed_cost = Decimal(feed_agg["cost"] or 0)
    cost_per_egg = None
    if net > 0 and feed_cost > 0:
        cost_per_egg = (feed_cost / Decimal(net)).quantize(Decimal("1"))

    item, product = ensure_eggs_stock_and_product(farm=farm)
    ept = eggs_per_tray_for_farm(farm)

    poultry_batches = AnimalBatch.objects.filter(
        farm=farm, species__code=Species.Code.POULTRY, status=AnimalBatch.Status.ACTIVE
    )
    if batch_id:
        poultry_batches = poultry_batches.filter(id=batch_id)
    headcount = poultry_batches.aggregate(t=Coalesce(Sum("current_count"), 0))["t"] or 0

    return {
        "from": date_from.isoformat(),
        "to": date_to.isoformat(),
        "batch_id": batch_id,
        "eggs_per_tray": ept,
        "collections_count": collections.count(),
        "eggs_gross": gross,
        "eggs_broken": broken,
        "eggs_net": net,
        "trays_equivalent": round(net / ept, 2) if ept else None,
        "lay_rate_percent_avg": lay_rate_avg,
        "active_poultry_headcount": int(headcount),
        "deaths_count": death_qty,
        "feed_consumed": str(feed_total),
        "feed_cost_xof": str(feed_cost),
        "cost_per_egg_xof": str(cost_per_egg) if cost_per_egg is not None else None,
        "stock_on_hand": str(item.quantity_on_hand),
        "product_id": str(product.id),
        "inventory_item_id": str(item.id),
    }


def flocks_overview(*, farm, days: int = 7) -> dict:
    """Poules et œufs ensemble : chaque bâtiment avec ses lots et leur ponte."""
    today = date.today()
    start = today - timedelta(days=days - 1)
    ept = eggs_per_tray_for_farm(farm)
    batches = list(
        AnimalBatch.objects.filter(
            farm=farm,
            species__code=Species.Code.POULTRY,
            status=AnimalBatch.Status.ACTIVE,
        ).order_by("code")
    )
    ids = [b.id for b in batches]

    eggs: dict = {}
    for row in (
        EggCollection.objects.filter(
            farm=farm, batch_id__in=ids, collected_at__range=(start, today)
        )
        .values("batch_id", "collected_at")
        .annotate(gross=Sum("quantity"), lost=Sum("broken"))
    ):
        eggs.setdefault(row["batch_id"], {})[row["collected_at"]] = (
            int(row["gross"] or 0),
            int(row["lost"] or 0),
        )
    deaths = {
        row["batch_id"]: abs(int(row["n"] or 0))
        for row in BatchEvent.objects.filter(
            farm=farm,
            batch_id__in=ids,
            event_type=BatchEvent.EventType.DEATH,
            event_date__range=(start, today),
        )
        .values("batch_id")
        .annotate(n=Sum("quantity"))
    }

    def flock(batch) -> dict:
        daily = eggs.get(batch.id, {})
        net = sum(g - b for g, b in daily.values())
        gross_today, lost_today = daily.get(today, (0, 0))
        heads = batch.current_count
        rate = (
            round(net / len(daily) / heads * 100, 1) if daily and heads else None
        )
        return {
            "id": str(batch.id),
            "code": batch.code,
            "name": batch.name,
            "formed_at": batch.formed_at.isoformat(),
            "age_weeks": max(0, (today - batch.formed_at).days // 7),
            "initial_count": batch.initial_count,
            "current_count": heads,
            "deaths": deaths.get(batch.id, 0),
            "eggs_today": gross_today - lost_today,
            "collected_today": today in daily,
            "eggs_net": net,
            "eggs_broken": sum(b for _, b in daily.values()),
            "trays": round(net / ept, 1),
            "lay_rate_pct": rate,
        }

    by_building: dict = {}
    for batch in batches:
        by_building.setdefault(batch.building_id, []).append(flock(batch))

    from apps.facilities.models import Building, PoultryType

    buildings = []
    for b in (
        Building.objects.filter(farm=farm)
        .select_related("poultry_type")
        .order_by("poultry_type__position", "poultry_type__name", "code")
    ):
        rows = by_building.pop(b.id, [])
        if not rows and not (
            b.is_active and b.building_type == Building.BuildingType.POULTRY_HOUSE
        ):
            continue
        buildings.append(
            {
                "id": str(b.id),
                "code": b.code,
                "name": b.name,
                "capacity": b.capacity,
                "type_id": str(b.poultry_type_id) if b.poultry_type_id else None,
                "type_name": b.poultry_type.name if b.poultry_type_id else "",
                # Sans type choisi, la collecte reste possible.
                "lays_eggs": b.poultry_type.lays_eggs if b.poultry_type_id else True,
                "heads": sum(r["current_count"] for r in rows),
                "batches": rows,
            }
        )
    flocks = [r for b in buildings for r in b["batches"]]
    unplaced = by_building.pop(None, [])
    return {
        "days": days,
        "eggs_per_tray": ept,
        "heads": sum(r["current_count"] for r in flocks + unplaced),
        "deaths": sum(r["deaths"] for r in flocks + unplaced),
        "types": [
            {
                "id": str(t.id),
                "name": t.name,
                "lays_eggs": t.lays_eggs,
                "heads": sum(
                    b["heads"] for b in buildings if b["type_id"] == str(t.id)
                ),
                "buildings": sum(1 for b in buildings if b["type_id"] == str(t.id)),
            }
            for t in PoultryType.objects.filter(farm=farm)
        ],
        "buildings": buildings,
        "unplaced": unplaced,
    }
