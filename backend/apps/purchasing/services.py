from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.common.documents import next_document_number
from apps.inventory.models import StockMovement
from apps.inventory.services import apply_stock_movement
from apps.invoicing.models import Invoice, InvoiceItem
from apps.permissions.models import Role
from apps.permissions.services import user_can_approve_financial
from apps.support.alerts import alert_role

from .models import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseRequest,
    PurchaseRequestItem,
)


def recalculate_request_total(request: PurchaseRequest) -> None:
    total = sum((i.line_total_xof for i in request.items.all()), Decimal("0"))
    request.total_estimated_xof = total
    request.save(update_fields=["total_estimated_xof", "updated_at"])


@transaction.atomic
def submit_purchase_request(*, request: PurchaseRequest, user) -> PurchaseRequest:
    if request.status not in {
        PurchaseRequest.Status.DRAFT,
        PurchaseRequest.Status.REJECTED,
    }:
        raise ValueError("Seule une demande brouillon ou rejetée peut être soumise.")
    if not request.items.exists():
        raise ValueError("Ajoutez au moins une ligne avant soumission.")
    if request.status == PurchaseRequest.Status.REJECTED:
        # Rejected cannot become approved order without new approval cycle.
        pass
    request.status = PurchaseRequest.Status.PENDING_APPROVAL
    request.rejection_reason = ""
    request.save(update_fields=["status", "rejection_reason", "updated_at"])
    log_action(
        user=user,
        farm=request.farm,
        action="SUBMIT",
        entity_type="PurchaseRequest",
        entity_id=str(request.id),
    )
    alert_role(
        farm=request.farm,
        role_code=Role.SystemCode.OWNER,
        exclude=user,
        kind="PURCHASE",
        title="Demande d'achat à approuver",
        body=f"{request.number} : {int(request.total_estimated_xof):,} FCFA".replace(",", " "),
        link="/app/approvals",
    )
    return request


@transaction.atomic
def approve_purchase_request(*, request: PurchaseRequest, user) -> PurchaseRequest:
    if request.status != PurchaseRequest.Status.PENDING_APPROVAL:
        raise ValueError("La demande n'est pas en attente d'approbation.")
    if not user_can_approve_financial(user=user, farm=request.farm):
        raise PermissionError("Seul le propriétaire peut approuver un engagement financier.")

    request.status = PurchaseRequest.Status.APPROVED
    request.approved_by = user
    request.approved_at = timezone.now()
    request.save(
        update_fields=["status", "approved_by", "approved_at", "updated_at"]
    )
    log_action(
        user=user,
        farm=request.farm,
        action="APPROVE",
        entity_type="PurchaseRequest",
        entity_id=str(request.id),
    )
    return request


@transaction.atomic
def reject_purchase_request(
    *, request: PurchaseRequest, user, reason: str = ""
) -> PurchaseRequest:
    if request.status != PurchaseRequest.Status.PENDING_APPROVAL:
        raise ValueError("La demande n'est pas en attente d'approbation.")
    if not user_can_approve_financial(user=user, farm=request.farm):
        raise PermissionError("Seul le propriétaire peut rejeter une demande d'achat.")

    request.status = PurchaseRequest.Status.REJECTED
    request.rejection_reason = reason
    request.approved_by = user
    request.approved_at = timezone.now()
    request.save(
        update_fields=[
            "status",
            "rejection_reason",
            "approved_by",
            "approved_at",
            "updated_at",
        ]
    )
    log_action(
        user=user,
        farm=request.farm,
        action="REJECT",
        entity_type="PurchaseRequest",
        entity_id=str(request.id),
        new_value={"reason": reason},
    )
    return request


@transaction.atomic
def create_order_from_request(*, request: PurchaseRequest, user) -> PurchaseOrder:
    if request.status != PurchaseRequest.Status.APPROVED:
        raise ValueError("Seule une demande approuvée peut devenir commande.")
    if request.status == PurchaseRequest.Status.REJECTED:
        raise ValueError("Une demande rejetée ne peut pas devenir commande.")
    if not request.supplier_id:
        raise ValueError("Fournisseur requis pour créer la commande.")

    order = PurchaseOrder.objects.create(
        farm=request.farm,
        number=next_document_number(PurchaseOrder, request.farm, "BC"),
        purchase_request=request,
        supplier=request.supplier,
        status=PurchaseOrder.Status.CONFIRMED,
        ordered_at=timezone.localdate(),
        created_by=user,
        total_xof=request.total_estimated_xof,
    )
    for line in request.items.all():
        PurchaseOrderItem.objects.create(
            farm=request.farm,
            order=order,
            product=line.product,
            description=line.description,
            quantity_ordered=line.quantity,
            unit=line.unit,
            unit_price_xof=line.unit_price_xof,
            line_total_xof=line.line_total_xof,
        )
    request.status = PurchaseRequest.Status.ORDERED
    request.save(update_fields=["status", "updated_at"])
    log_action(
        user=user,
        farm=request.farm,
        action="CREATE",
        entity_type="PurchaseOrder",
        entity_id=str(order.id),
        new_value={"from_request": str(request.id)},
    )
    return order


@transaction.atomic
def validate_goods_receipt(*, receipt: GoodsReceipt, user) -> GoodsReceipt:
    if receipt.status != GoodsReceipt.Status.DRAFT:
        raise ValueError("Réception déjà validée ou annulée.")
    if not receipt.items.exists():
        raise ValueError("Aucune ligne de réception.")

    order = receipt.purchase_order
    for line in receipt.items.select_related("order_item", "order_item__product"):
        order_item = line.order_item
        remaining = order_item.quantity_ordered - order_item.quantity_received
        if line.quantity_received > remaining:
            raise ValueError(
                f"Quantité reçue supérieure au reste pour {order_item.description}."
            )
        order_item.quantity_received += line.quantity_received
        order_item.save(update_fields=["quantity_received", "updated_at"])

        product = order_item.product
        if product and product.track_stock and product.inventory_item_id:
            apply_stock_movement(
                farm=receipt.farm,
                item=product.inventory_item,
                movement_type=StockMovement.MovementType.IN,
                quantity=line.quantity_received,
                moved_at=timezone.now(),
                unit_cost_xof=order_item.unit_price_xof,
                reference=receipt.number,
                reason="Réception fournisseur",
                user=user,
            )

    # Avoid stale prefetch cache on the order instance (identity map).
    order.refresh_from_db()
    if hasattr(order, "_prefetched_objects_cache"):
        order._prefetched_objects_cache.pop("items", None)
    items = list(order.items.all())
    if all(i.quantity_received >= i.quantity_ordered for i in items):
        order.status = PurchaseOrder.Status.RECEIVED
    elif any(i.quantity_received > 0 for i in items):
        order.status = PurchaseOrder.Status.PARTIALLY_RECEIVED
    order.save(update_fields=["status", "updated_at"])

    receipt.status = GoodsReceipt.Status.VALIDATED
    receipt.received_by = user
    receipt.save(update_fields=["status", "received_by", "updated_at"])
    log_action(
        user=user,
        farm=receipt.farm,
        action="VALIDATE",
        entity_type="GoodsReceipt",
        entity_id=str(receipt.id),
    )
    return receipt


@transaction.atomic
def receive_remaining_from_order(
    *, order: PurchaseOrder, user, auto_validate: bool = True
) -> GoodsReceipt:
    """Create a goods receipt for remaining quantities; optionally validate it."""
    if order.status in {
        PurchaseOrder.Status.CANCELLED,
        PurchaseOrder.Status.RECEIVED,
    }:
        raise ValueError("Cette commande ne peut plus être réceptionnée.")

    lines = []
    for item in order.items.all():
        remaining = item.quantity_ordered - item.quantity_received
        if remaining > 0:
            lines.append((item, remaining))
    if not lines:
        raise ValueError("Aucune quantité restante à réceptionner.")

    receipt = GoodsReceipt.objects.create(
        farm=order.farm,
        number=next_document_number(GoodsReceipt, order.farm, "BR"),
        purchase_order=order,
        status=GoodsReceipt.Status.DRAFT,
        received_at=timezone.localdate(),
        notes="Réception du reste commandé",
    )
    for order_item, qty in lines:
        GoodsReceiptItem.objects.create(
            farm=order.farm,
            receipt=receipt,
            order_item=order_item,
            quantity_received=qty,
            quality_ok=True,
        )
    if auto_validate:
        receipt = validate_goods_receipt(receipt=receipt, user=user)
    return receipt


@transaction.atomic
def create_supplier_invoice_from_order(
    *, order: PurchaseOrder, user, tax_xof: Decimal | None = None
) -> Invoice:
    """Create a supplier invoice linked to a purchase order (distinct document)."""
    if order.status == PurchaseOrder.Status.CANCELLED:
        raise ValueError("Impossible de facturer une commande annulée.")
    if not order.supplier_id:
        raise ValueError("Fournisseur manquant sur la commande.")
    if Invoice.objects.filter(
        farm=order.farm,
        purchase_order=order,
        invoice_type=Invoice.InvoiceType.SUPPLIER,
    ).exclude(status=Invoice.Status.CANCELLED).exists():
        raise ValueError("Une facture fournisseur existe déjà pour cette commande.")

    tax = Decimal(tax_xof or 0)
    invoice = Invoice.objects.create(
        farm=order.farm,
        number=next_document_number(Invoice, order.farm, "FF"),
        invoice_type=Invoice.InvoiceType.SUPPLIER,
        status=Invoice.Status.ISSUED,
        partner=order.supplier,
        purchase_order=order,
        issued_at=timezone.localdate(),
        created_by=user,
        tax_xof=tax,
        notes=f"Issue de la commande {order.number}",
    )
    subtotal = Decimal("0")
    for line in order.items.all():
        qty = line.quantity_ordered
        price = line.unit_price_xof
        line_total = (qty * price).quantize(Decimal("1"))
        InvoiceItem.objects.create(
            farm=order.farm,
            invoice=invoice,
            product=line.product,
            description=line.description,
            quantity=qty,
            unit=line.unit,
            unit_price_xof=price,
            line_total_xof=line_total,
        )
        subtotal += line_total
    invoice.subtotal_xof = subtotal
    invoice.total_xof = subtotal + tax
    invoice.save(update_fields=["subtotal_xof", "total_xof", "updated_at"])
    log_action(
        user=user,
        farm=order.farm,
        action="CREATE",
        entity_type="Invoice",
        entity_id=str(invoice.id),
        new_value={"from_purchase_order": str(order.id)},
    )
    return invoice
