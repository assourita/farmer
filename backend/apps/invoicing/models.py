from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class Invoice(UUIDModel, TimeStampedModel):
    class InvoiceType(models.TextChoices):
        CUSTOMER = "CUSTOMER", "Facture client"
        SUPPLIER = "SUPPLIER", "Facture fournisseur"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        ISSUED = "ISSUED", "Émise"
        PARTIALLY_PAID = "PARTIALLY_PAID", "Partiellement payée"
        PAID = "PAID", "Payée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="invoices"
    )
    number = models.CharField(max_length=40)
    invoice_type = models.CharField(max_length=20, choices=InvoiceType.choices)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ISSUED
    )
    partner = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.PROTECT,
        related_name="invoices",
    )
    purchase_order = models.ForeignKey(
        "purchasing.PurchaseOrder",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices",
    )
    sales_order = models.ForeignKey(
        "sales.SalesOrder",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices",
    )
    delivery_note = models.ForeignKey(
        "deliveries.DeliveryNote",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices",
    )
    issued_at = models.DateField()
    due_at = models.DateField(null=True, blank=True)
    subtotal_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    tax_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    total_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    amount_paid_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )
    notes = models.TextField(blank=True)
    # Autorisation de règlement (propriétaire) — le gérant peut ensuite enregistrer.
    payment_authorized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices_payment_authorized",
    )
    payment_authorized_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_invoice_number"
            ),
        ]

    @property
    def balance_due_xof(self) -> Decimal:
        return self.total_xof - self.amount_paid_xof


class InvoiceItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="invoice_items"
    )
    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoice_items",
    )
    description = models.CharField(max_length=255)
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit = models.CharField(max_length=30, default="unité")
    unit_price_xof = models.DecimalField(max_digits=14, decimal_places=0)
    line_total_xof = models.DecimalField(max_digits=14, decimal_places=0)
