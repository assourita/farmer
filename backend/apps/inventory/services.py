from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.utils import timezone

from .models import InventoryItem, StockMovement

ZERO = Decimal("0")


def _money(value) -> Decimal | None:
    if value is None or value == "":
        return None
    return Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def _qty(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.001"))


def _signed_delta(movement_type: str, quantity: Decimal) -> Decimal:
    qty = abs(quantity)
    if movement_type in {
        StockMovement.MovementType.IN,
        StockMovement.MovementType.RETURN,
    }:
        return qty
    if movement_type == StockMovement.MovementType.OUT:
        return -qty
    if movement_type == StockMovement.MovementType.TRANSFER:
        # Transfer out of current location/item; destination handled separately later.
        return -qty
    if movement_type == StockMovement.MovementType.ADJUSTMENT:
        return quantity  # can be + or -
    if movement_type == StockMovement.MovementType.INVENTORY:
        # quantity = counted stock; delta computed against current
        return quantity  # caller replaces with counted - current
    raise ValueError(f"Type de mouvement inconnu: {movement_type}")


def _update_pmp_on_in(
    *,
    item: InventoryItem,
    qty_before: Decimal,
    qty_in: Decimal,
    unit_cost: Decimal,
) -> None:
    """PMP simple : (qty_avant × prix + qty_in × coût) / qty_après."""
    qty_after = qty_before + qty_in
    if qty_after <= 0:
        item.indicative_purchase_price = unit_cost
        return
    old_price = item.indicative_purchase_price
    if old_price is None or qty_before <= 0:
        item.indicative_purchase_price = unit_cost
        return
    total = (qty_before * Decimal(old_price)) + (qty_in * unit_cost)
    item.indicative_purchase_price = (total / qty_after).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )


@transaction.atomic
def apply_stock_movement(
    *,
    farm,
    item: InventoryItem,
    movement_type: str,
    quantity: Decimal,
    moved_at=None,
    unit_cost_xof=None,
    reference: str = "",
    location_from: str = "",
    location_to: str = "",
    reason: str = "",
    notes: str = "",
    user=None,
) -> StockMovement:
    if item.farm_id != farm.id:
        raise ValueError("L'article n'appartient pas à la ferme active.")

    item = InventoryItem.objects.select_for_update().get(pk=item.pk)
    quantity = _qty(quantity)
    unit_cost = _money(unit_cost_xof)
    qty_before = item.quantity_on_hand

    if movement_type == StockMovement.MovementType.INVENTORY:
        counted = abs(quantity)
        delta = counted - qty_before
        quantity_after = counted
        stored_quantity = counted
    else:
        delta = _signed_delta(movement_type, quantity)
        quantity_after = qty_before + delta
        stored_quantity = abs(quantity)

    if quantity_after < 0:
        raise ValueError("Stock insuffisant pour cette opération.")

    # Héritage du coût unitaire sur sorties / transferts
    if (
        unit_cost is None
        and movement_type
        in {
            StockMovement.MovementType.OUT,
            StockMovement.MovementType.TRANSFER,
        }
        and item.indicative_purchase_price is not None
    ):
        unit_cost = _money(item.indicative_purchase_price)

    # PMP sur entrées / retours valorisés
    update_fields = ["quantity_on_hand", "updated_at"]
    if (
        movement_type
        in {
            StockMovement.MovementType.IN,
            StockMovement.MovementType.RETURN,
        }
        and unit_cost is not None
        and delta > 0
    ):
        _update_pmp_on_in(
            item=item,
            qty_before=qty_before,
            qty_in=delta,
            unit_cost=unit_cost,
        )
        update_fields.append("indicative_purchase_price")

    # Ajustement positif avec coût → traiter comme entrée partielle pour le PMP
    if (
        movement_type == StockMovement.MovementType.ADJUSTMENT
        and delta > 0
        and unit_cost is not None
    ):
        _update_pmp_on_in(
            item=item,
            qty_before=qty_before,
            qty_in=delta,
            unit_cost=unit_cost,
        )
        if "indicative_purchase_price" not in update_fields:
            update_fields.append("indicative_purchase_price")

    item.quantity_on_hand = quantity_after
    item.save(update_fields=update_fields)

    return StockMovement.objects.create(
        farm=farm,
        item=item,
        movement_type=movement_type,
        quantity=stored_quantity,
        quantity_delta=delta,
        quantity_after=quantity_after,
        unit_cost_xof=unit_cost,
        reference=reference,
        location_from=location_from,
        location_to=location_to,
        reason=reason,
        notes=notes,
        moved_at=moved_at or timezone.now(),
        created_by=user,
    )


@transaction.atomic
def apply_physical_inventory(
    *,
    farm,
    item: InventoryItem,
    counted_quantity: Decimal,
    notes: str = "",
    reference: str = "",
    user=None,
) -> StockMovement:
    """Inventaire physique : le stock devient la quantité comptée."""
    return apply_stock_movement(
        farm=farm,
        item=item,
        movement_type=StockMovement.MovementType.INVENTORY,
        quantity=_qty(counted_quantity),
        reason="Inventaire physique",
        notes=notes,
        reference=reference or "INV-PHYSIQUE",
        user=user,
    )
