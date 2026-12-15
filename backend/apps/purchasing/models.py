from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class PurchaseRequest(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        PENDING_APPROVAL = "PENDING_APPROVAL", "En attente d'approbation"
        APPROVED = "APPROVED", "Approuvée"
        REJECTED = "REJECTED", "Rejetée"
        CANCELLED = "CANCELLED", "Annulée"
        ORDERED = "ORDERED", "Commandée"

    class Category(models.TextChoices):
        ANIMALS = "ANIMALS", "Animaux"
        FEED = "FEED", "Aliments"
        MEDICINE = "MEDICINE", "Médicaments"
        VACCINE = "VACCINE", "Vaccins"
        MATERIAL = "MATERIAL", "Matériel"
        EQUIPMENT = "EQUIPMENT", "Équipements"
        SERVICE = "SERVICE", "Services"
        TRANSPORT = "TRANSPORT", "Transport"
        OTHER = "OTHER", "Autres"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="purchase_requests"
    )
    number = models.CharField(max_length=40)
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.OTHER
    )
    status = models.CharField(
        max_length=30, choices=Status.choices, default=Status.DRAFT
    )
    supplier = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchase_requests",
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="purchase_requests_created",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchase_requests_approved",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    total_estimated_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_purchase_request_number"
            ),
        ]

    def __str__(self) -> str:
        return self.number


class PurchaseRequestItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="purchase_request_items"
    )
    request = models.ForeignKey(
        PurchaseRequest, on_delete=models.CASCADE, related_name="items"
    )
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchase_request_items",
    )
    description = models.CharField(max_length=255)
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit = models.CharField(max_length=30, default="unité")
    unit_price_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )
    line_total_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )

    class Meta:
        ordering = ["created_at"]


class PurchaseOrder(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        CONFIRMED = "CONFIRMED", "Confirmée"
        PARTIALLY_RECEIVED = "PARTIALLY_RECEIVED", "Réception partielle"
        RECEIVED = "RECEIVED", "Réceptionnée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="purchase_orders"
    )
    number = models.CharField(max_length=40)
    purchase_request = models.ForeignKey(
        PurchaseRequest,
        on_delete=models.PROTECT,
        related_name="orders",
        null=True,
        blank=True,
    )
    supplier = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.PROTECT,
        related_name="purchase_orders",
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
        related_name="purchase_orders_created",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_purchase_order_number"
            ),
        ]

    def __str__(self) -> str:
        return self.number


class PurchaseOrderItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="purchase_order_items"
    )
    order = models.ForeignKey(
        PurchaseOrder, on_delete=models.CASCADE, related_name="items"
    )
    product = models.ForeignKey(
        "catalog.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="purchase_order_items",
    )
    description = models.CharField(max_length=255)
    quantity_ordered = models.DecimalField(max_digits=14, decimal_places=3)
    quantity_received = models.DecimalField(
        max_digits=14, decimal_places=3, default=Decimal("0")
    )
    unit = models.CharField(max_length=30, default="unité")
    unit_price_xof = models.DecimalField(max_digits=14, decimal_places=0)
    line_total_xof = models.DecimalField(max_digits=14, decimal_places=0)

    class Meta:
        ordering = ["created_at"]


class GoodsReceipt(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        VALIDATED = "VALIDATED", "Validée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="goods_receipts"
    )
    number = models.CharField(max_length=40)
    purchase_order = models.ForeignKey(
        PurchaseOrder, on_delete=models.PROTECT, related_name="receipts"
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT
    )
    received_at = models.DateField()
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="goods_receipts",
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_goods_receipt_number"
            ),
        ]


class GoodsReceiptItem(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="goods_receipt_items"
    )
    receipt = models.ForeignKey(
        GoodsReceipt, on_delete=models.CASCADE, related_name="items"
    )
    order_item = models.ForeignKey(
        PurchaseOrderItem,
        on_delete=models.PROTECT,
        related_name="receipt_items",
    )
    quantity_received = models.DecimalField(max_digits=14, decimal_places=3)
    quality_ok = models.BooleanField(default=True)
    notes = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["created_at"]
