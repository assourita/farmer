from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.batches.models import BatchEvent
from apps.batches.services import apply_batch_event
from apps.inventory.models import StockMovement
from apps.inventory.services import apply_stock_movement
from apps.livestock.models import Animal
from apps.common.documents import next_document_number
from apps.sales.models import SalesOrder

from .models import DeliveryNote, DeliveryNoteItem


@transaction.atomic
def confirm_delivery(
    *, delivery: DeliveryNote, user, stock_already_out: bool = False
) -> DeliveryNote:
    """Confirm delivery: stock/animal/batch updates happen here — not on quote/order.

    stock_already_out : un coursier a déjà fait sortir les produits du stock.
    """
    if delivery.status != DeliveryNote.Status.DRAFT:
        raise ValueError("Livraison déjà confirmée ou annulée.")
    if not delivery.items.exists():
        raise ValueError("Aucune ligne de livraison.")

    order = delivery.sales_order
    for line in delivery.items.select_related(
        "order_item",
        "order_item__product",
        "order_item__animal",
        "order_item__batch",
    ):
        order_item = line.order_item
        remaining = order_item.quantity_ordered - order_item.quantity_delivered
        if line.quantity_delivered > remaining:
            raise ValueError(
                f"Quantité livrée supérieure au reste pour {order_item.description}."
            )
        order_item.quantity_delivered += line.quantity_delivered
        order_item.save(update_fields=["quantity_delivered", "updated_at"])

        if order_item.animal_id:
            animal = order_item.animal
            animal.status = Animal.Status.SOLD
            animal.save(update_fields=["status", "updated_at"])

        if order_item.batch_id:
            apply_batch_event(
                farm=delivery.farm,
                batch=order_item.batch,
                event_type=BatchEvent.EventType.SALE,
                quantity=int(line.quantity_delivered),
                event_date=delivery.delivered_at,
                reason=f"Livraison {delivery.number}",
                user=user,
            )

        product = order_item.product
        if (
            not stock_already_out
            and product
            and product.track_stock
            and product.inventory_item_id
        ):
            apply_stock_movement(
                farm=delivery.farm,
                item=product.inventory_item,
                movement_type=StockMovement.MovementType.OUT,
                quantity=line.quantity_delivered,
                moved_at=timezone.now(),
                reference=delivery.number,
                reason="Livraison client",
                user=user,
            )

    # Avoid stale prefetch cache on the order instance (identity map).
    if hasattr(order, "_prefetched_objects_cache"):
        order._prefetched_objects_cache.pop("items", None)
    items = list(order.items.all())
    if all(i.quantity_delivered >= i.quantity_ordered for i in items):
        order.status = SalesOrder.Status.DELIVERED
    elif any(i.quantity_delivered > 0 for i in items):
        order.status = SalesOrder.Status.PARTIALLY_DELIVERED
    order.save(update_fields=["status", "updated_at"])

    delivery.status = DeliveryNote.Status.CONFIRMED
    delivery.delivered_by = user
    delivery.save(update_fields=["status", "delivered_by", "updated_at"])
    log_action(
        user=user,
        farm=delivery.farm,
        action="CONFIRM",
        entity_type="DeliveryNote",
        entity_id=str(delivery.id),
    )
    return delivery


@transaction.atomic
def deliver_remaining_from_order(
    *, order: SalesOrder, user, auto_confirm: bool = True
) -> DeliveryNote:
    """Create a delivery for remaining ordered quantities; optionally confirm."""
    if order.status in {
        SalesOrder.Status.CANCELLED,
        SalesOrder.Status.DELIVERED,
    }:
        raise ValueError("Cette commande ne peut plus être livrée.")

    lines = []
    for item in order.items.all():
        remaining = item.quantity_ordered - item.quantity_delivered
        if remaining > 0:
            lines.append((item, remaining))
    if not lines:
        raise ValueError("Aucune quantité restante à livrer.")

    delivery = DeliveryNote.objects.create(
        farm=order.farm,
        number=next_document_number(DeliveryNote, order.farm, "BL"),
        sales_order=order,
        status=DeliveryNote.Status.DRAFT,
        delivered_at=timezone.localdate(),
        notes="Livraison du reste commandé",
    )
    for order_item, qty in lines:
        DeliveryNoteItem.objects.create(
            farm=order.farm,
            delivery=delivery,
            order_item=order_item,
            quantity_delivered=qty,
        )
    if auto_confirm:
        delivery = confirm_delivery(delivery=delivery, user=user)
    return delivery
