from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class SalesQuote(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        SENT = "SENT", "Envoyé"
        ACCEPTED = "ACCEPTED", "Accepté"
        REJECTED = "REJECTED", "Rejeté"
        EXPIRED = "EXPIRED", "Expiré"
        CONVERTED = "CONVERTED", "Converti"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="sales_quotes"
    )
    number = models.CharField(max_length=40)
    customer = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.PROTECT,
        related_name="sales_quotes",
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT
    )
    quoted_at = models.DateField()
    valid_until = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    total_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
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
                fields=["farm", "number"], name="uniq_sales_quote_number"
            ),
        ]


class SalesQuoteItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="sales_quote_items"
    )
    quote = models.ForeignKey(SalesQuote, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_quote_items",
    )
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_quote_items",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_quote_items",
    )
    description = models.CharField(max_length=255)
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit = models.CharField(max_length=30, default="unité")
    unit_price_xof = models.DecimalField(max_digits=14, decimal_places=0)
    line_total_xof = models.DecimalField(max_digits=14, decimal_places=0)


class SalesOrder(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        CONFIRMED = "CONFIRMED", "Confirmée"
        PARTIALLY_DELIVERED = "PARTIALLY_DELIVERED", "Livraison partielle"
        DELIVERED = "DELIVERED", "Livrée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="sales_orders"
    )
    number = models.CharField(max_length=40)
    quote = models.ForeignKey(
        SalesQuote,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="orders",
    )
    customer = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.PROTECT,
        related_name="sales_orders",
    )
    status = models.CharField(
        max_length=30, choices=Status.choices, default=Status.CONFIRMED
    )
    ordered_at = models.DateField()
    notes = models.TextField(blank=True)
    total_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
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
                fields=["farm", "number"], name="uniq_sales_order_number"
            ),
        ]


class SalesOrderItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="sales_order_items"
    )
    order = models.ForeignKey(SalesOrder, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_order_items",
    )
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_order_items",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_order_items",
    )
    description = models.CharField(max_length=255)
    quantity_ordered = models.DecimalField(max_digits=14, decimal_places=3)
    quantity_delivered = models.DecimalField(
        max_digits=14, decimal_places=3, default=Decimal("0")
    )
    unit = models.CharField(max_length=30, default="unité")
    unit_price_xof = models.DecimalField(max_digits=14, decimal_places=0)
    line_total_xof = models.DecimalField(max_digits=14, decimal_places=0)
