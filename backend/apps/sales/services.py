"""Sales-side document helpers (invoice from order, etc.)."""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.common.documents import next_document_number
from apps.invoicing.models import Invoice, InvoiceItem

from .models import SalesOrder


@transaction.atomic
def create_customer_invoice_from_order(
    *, order: SalesOrder, user, tax_xof: Decimal | None = None
) -> Invoice:
    """Create a customer invoice linked to a sales order (distinct document)."""
    if order.status == SalesOrder.Status.CANCELLED:
        raise ValueError("Impossible de facturer une commande annulée.")
    if not order.customer_id:
        raise ValueError("Client manquant sur la commande.")
    if (
        Invoice.objects.filter(
            farm=order.farm,
            sales_order=order,
            invoice_type=Invoice.InvoiceType.CUSTOMER,
        )
        .exclude(status=Invoice.Status.CANCELLED)
        .exists()
    ):
        raise ValueError("Une facture client existe déjà pour cette commande.")

    tax = Decimal(tax_xof or 0)
    invoice = Invoice.objects.create(
        farm=order.farm,
        number=next_document_number(Invoice, order.farm, "FC"),
        invoice_type=Invoice.InvoiceType.CUSTOMER,
        status=Invoice.Status.ISSUED,
        partner=order.customer,
        sales_order=order,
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
        new_value={"from_sales_order": str(order.id)},
    )
    return invoice
