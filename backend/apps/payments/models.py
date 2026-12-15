from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class Payment(UUIDModel, TimeStampedModel):
    class Direction(models.TextChoices):
        INBOUND = "INBOUND", "Encaissement"
        OUTBOUND = "OUTBOUND", "Décaissement"

    class Method(models.TextChoices):
        CASH = "CASH", "Espèces"
        MOBILE_MONEY = "MOBILE_MONEY", "Mobile Money"
        BANK_TRANSFER = "BANK_TRANSFER", "Virement"
        CHECK = "CHECK", "Chèque"

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        CONFIRMED = "CONFIRMED", "Confirmé"
        CANCELLED = "CANCELLED", "Annulé"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="payments"
    )
    reference = models.CharField(max_length=80)
    direction = models.CharField(max_length=20, choices=Direction.choices)
    method = models.CharField(max_length=20, choices=Method.choices)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.CONFIRMED
    )
    amount_xof = models.DecimalField(max_digits=14, decimal_places=0)
    currency = models.CharField(max_length=3, default="XOF")
    partner = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments",
    )
    cash_account = models.ForeignKey(
        "treasury.CashAccount",
        on_delete=models.PROTECT,
        related_name="payments",
        null=True,
        blank=True,
    )
    paid_at = models.DateTimeField()
    # Mobile Money
    mm_operator = models.CharField(max_length=80, blank=True)
    mm_transaction_ref = models.CharField(max_length=120, blank=True)
    # Bank transfer
    bank_name = models.CharField(max_length=120, blank=True)
    bank_reference = models.CharField(max_length=120, blank=True)
    # Check
    check_number = models.CharField(max_length=80, blank=True)
    check_bank = models.CharField(max_length=120, blank=True)
    check_issued_at = models.DateField(null=True, blank=True)
    check_cashed_at = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments_created",
    )

    class Meta:
        ordering = ["-paid_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "reference"], name="uniq_payment_reference_per_farm"
            ),
        ]


class PaymentAllocation(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="payment_allocations"
    )
    payment = models.ForeignKey(
        Payment, on_delete=models.CASCADE, related_name="allocations"
    )
    invoice = models.ForeignKey(
        "invoicing.Invoice", on_delete=models.PROTECT, related_name="allocations"
    )
    amount_xof = models.DecimalField(max_digits=14, decimal_places=0)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["payment", "invoice"], name="uniq_allocation_payment_invoice"
            ),
        ]
