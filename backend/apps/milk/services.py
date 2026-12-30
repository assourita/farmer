"""Traites, mise en stock du lait et indicateurs laitiers."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Sum

from apps.audit.services import log_action
from apps.catalog.models import Product
from apps.health.models import HealthRecord
from apps.inventory.models import InventoryItem, StockMovement
from apps.inventory.services import apply_stock_movement
from apps.livestock.models import Animal
from apps.species.models import Species

from .models import ZERO, MilkCollection

MILK_ITEM_CODE = "LAIT"
MILK_PRODUCT_CODE = "LAIT"
DAIRY_SPECIES = (Species.Code.CATTLE, Species.Code.GOAT, Species.Code.SHEEP)
_GONE = (
    Animal.Status.SOLD,
    Animal.Status.DEAD,
    Animal.Status.TRANSFERRED,
    Animal.Status.ARCHIVED,
)



def ensure_milk_stock_and_product(*, farm):
    """Crée (si besoin) l'article de stock et le produit Lait de la ferme."""
    item, _ = InventoryItem.objects.get_or_create(
        farm=farm,
        code=MILK_ITEM_CODE,
        defaults={
            "name": "Lait frais",
            "category": InventoryItem.Category.AGRICULTURAL,
            "unit": "litre",
            "notes": "Stock de lait issu des traites.",
        },
    )
    product, _ = Product.objects.get_or_create(
        farm=farm,
        code=MILK_PRODUCT_CODE,
        defaults={
            "name": "Lait frais",
            "product_type": Product.ProductType.MILK,
            "unit": "litre",
            "track_stock": True,
            "inventory_item": item,
            # Le gérant fixe lui-même le prix du litre.
            "sale_price_xof": ZERO,
        },
    )
    if product.inventory_item_id != item.id or not product.track_stock:
        product.inventory_item = item
        product.track_stock = True
        product.save(update_fields=["inventory_item", "track_stock", "updated_at"])
    return item, product


def set_milk_price(*, farm, user, price_xof: Decimal) -> Decimal:
    """Le gérant fixe le prix du litre de sa ferme."""
    _, product = ensure_milk_stock_and_product(farm=farm)
    old = product.sale_price_xof
    product.sale_price_xof = price_xof
    product.save(update_fields=["sale_price_xof", "updated_at"])
    log_action(
        user=user,
        farm=farm,
        action="UPDATE",
        entity_type="Product",
        entity_id=str(product.id),
        old_value={"sale_price_xof": str(old)},
        new_value={"sale_price_xof": str(price_xof)},
    )
    return price_xof


def treatment_end(*, farm, on: date, animal=None, batch=None) -> date | None:
    """Dernier jour du traitement en cours à cette date (lait à ne pas vendre)."""
    records = HealthRecord.objects.filter(
        farm=farm,
        record_type=HealthRecord.RecordType.TREATMENT,
        validation_status=HealthRecord.ValidationStatus.VALIDATED,
        duration_days__gt=0,
        recorded_at__lte=on,
    )
    if animal is not None:
        records = records.filter(animal=animal)
    elif batch is not None:
        records = records.filter(batch=batch)
    else:
        return None
    ends = [r.recorded_at + timedelta(days=r.duration_days - 1) for r in records]
    end = max(ends, default=None)
    return end if end and end >= on else None


@transaction.atomic
def record_milking(
    *,
    farm,
    user,
    collected_at: date,
    quantity_l,
    session: str = MilkCollection.Session.MORNING,
    species: Species | None = None,
    animal: Animal | None = None,
    batch=None,
    animals_milked: int | None = None,
    home_use_l=ZERO,
    lost_l=ZERO,
    notes: str = "",
) -> MilkCollection:
    if animal is not None and batch is not None:
        raise ValueError("Choisissez un animal ou un lot, pas les deux.")
    for obj in (animal, batch):
        if obj is not None and obj.farm_id != farm.id:
            raise ValueError("L’animal ou le lot n’appartient pas à cette ferme.")
    source = animal or batch
    if source is not None:
        species = source.species
    if species is None:
        raise ValueError("Indiquez l’espèce traite : vaches, chèvres ou brebis.")
    if species.code not in DAIRY_SPECIES:
        raise ValueError("Seuls les bovins, caprins et ovins donnent du lait.")
    if session not in MilkCollection.Session.values:
        raise ValueError("Indiquez la traite du matin ou du soir.")
    if collected_at > date.today():
        raise ValueError("La traite ne peut pas être datée dans le futur.")

    quantity = Decimal(str(quantity_l or 0))
    home = Decimal(str(home_use_l or 0))
    lost = Decimal(str(lost_l or 0))
    if quantity <= 0:
        raise ValueError("Indiquez le nombre de litres traits.")
    if home < 0 or lost < 0:
        raise ValueError("Quantités invalides.")
    net = quantity - home - lost
    if net < 0:
        raise ValueError("La part gardée et les pertes dépassent les litres traits.")

    if animal is not None:
        if animal.sex == Animal.Sex.MALE:
            raise ValueError("Cet animal est un mâle.")
        if animal.status in _GONE or animal.is_archived:
            raise ValueError("Cet animal n’est plus dans la ferme.")
        if MilkCollection.objects.filter(
            animal=animal, collected_at=collected_at, session=session
        ).exists():
            raise ValueError("Cette traite est déjà enregistrée pour cet animal.")
        animals_milked = 1
    end = treatment_end(farm=farm, on=collected_at, animal=animal, batch=batch)
    if end and net > 0:
        raise ValueError(
            f"En traitement jusqu’au {end:%d/%m/%Y} : ce lait ne doit pas être vendu. "
            "Comptez tous les litres en pertes."
        )

    movement = None
    item, _product = ensure_milk_stock_and_product(farm=farm)
    if net > 0:
        label = str(
            getattr(source, "internal_id", None)
            or getattr(source, "code", None)
            or species.name
        )
        movement = apply_stock_movement(
            farm=farm,
            item=item,
            movement_type=StockMovement.MovementType.IN,
            quantity=net,
            reference=f"TRAITE-{collected_at.isoformat()}",
            reason="Traite",
            notes=notes or label,
            user=user,
        )
    row = MilkCollection.objects.create(
        farm=farm,
        collected_at=collected_at,
        session=session,
        species=species,
        animal=animal,
        batch=batch,
        animals_milked=animals_milked or None,
        quantity_l=quantity,
        home_use_l=home,
        lost_l=lost,
        notes=notes or "",
        stock_movement=movement,
        created_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="MilkCollection",
        entity_id=str(row.id),
        new_value={
            "collected_at": collected_at.isoformat(),
            "session": session,
            "species": species.code,
            "quantity_l": str(quantity),
            "home_use_l": str(home),
            "lost_l": str(lost),
            "net_l": str(net),
        },
    )
    return row


def _totals(qs) -> dict:
    agg = qs.aggregate(q=Sum("quantity_l"), h=Sum("home_use_l"), p=Sum("lost_l"))
    gross, home, lost = (agg[k] or ZERO for k in ("q", "h", "p"))
    return {
        "liters": str(gross),
        "home_l": str(home),
        "lost_l": str(lost),
        "net_l": str(gross - home - lost),
    }


def milk_kpi(*, farm, date_from: date | None = None, date_to: date | None = None) -> dict:
    """Litres traits, part vendue, litres par femelle et meilleures laitières."""
    date_to = date_to or date.today()
    date_from = date_from or (date_to - timedelta(days=6))
    if date_from > date_to:
        date_from, date_to = date_to, date_from
    rows = MilkCollection.objects.filter(
        farm=farm, collected_at__range=(date_from, date_to)
    ).order_by()
    totals = _totals(rows)

    per_day = {
        r["collected_at"]: r["q"]
        for r in rows.values("collected_at").annotate(q=Sum("quantity_l"))
    }
    days = (date_to - date_from).days + 1
    daily = [
        {
            "date": (date_from + timedelta(days=i)).isoformat(),
            "liters": str(per_day.get(date_from + timedelta(days=i), ZERO)),
        }
        for i in range(days)
    ]

    # Litres par femelle et par traite : seulement les saisies qui donnent l'effectif.
    counted = rows.filter(animals_milked__gt=0).aggregate(
        q=Sum("quantity_l"), n=Sum("animals_milked")
    )
    per_animal = (
        (counted["q"] / counted["n"]).quantize(Decimal("0.01")) if counted["n"] else None
    )

    item, product = ensure_milk_stock_and_product(farm=farm)
    price = product.sale_price_xof or ZERO
    return {
        "from": date_from.isoformat(),
        "to": date_to.isoformat(),
        **totals,
        "milkings_count": rows.count(),
        "liters_per_day": str(
            (Decimal(totals["liters"]) / days).quantize(Decimal("0.1"))
        ),
        "liters_per_animal": str(per_animal) if per_animal is not None else None,
        "daily": daily,
        "by_session": [
            {"session": r["session"], "liters": str(r["q"])}
            for r in rows.values("session").annotate(q=Sum("quantity_l")).order_by("session")
        ],
        "by_species": [
            {"code": r["species__code"], "name": r["species__name"], "liters": str(r["q"])}
            for r in rows.values("species__code", "species__name")
            .annotate(q=Sum("quantity_l"))
            .order_by("-q")
        ],
        "top_animals": [
            {
                "animal_id": str(r["animal_id"]),
                "internal_id": r["animal__internal_id"],
                "name": r["animal__name"],
                "liters": str(r["q"]),
                "days": r["d"],
                "liters_per_day": str((r["q"] / r["d"]).quantize(Decimal("0.1"))),
            }
            for r in rows.filter(animal__isnull=False)
            .values("animal_id", "animal__internal_id", "animal__name")
            .annotate(q=Sum("quantity_l"), d=Count("collected_at", distinct=True))
            .order_by("-q")[:5]
        ],
        "stock_on_hand": str(item.quantity_on_hand),
        "price_xof": str(price),
        "value_xof": str((Decimal(totals["net_l"]) * price).quantize(Decimal("1"))),
        "product_id": str(product.id),
        "inventory_item_id": str(item.id),
    }


