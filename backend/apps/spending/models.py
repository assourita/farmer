from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class SpendingRequest(UUIDModel, TimeStampedModel):
    """Sortie d'argent préparée par le gérant ; elle n'a lieu qu'avec l'accord du propriétaire."""

    class Kind(models.TextChoices):
        EXPENSE = "EXPENSE", "Dépense"
        ADVANCE = "ADVANCE", "Avance sur salaire"
        SALARY = "SALARY", "Salaire"

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente du propriétaire"
        APPROVED = "APPROVED", "Approuvée et payée"
        REJECTED = "REJECTED", "Refusée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="spending_requests"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.EXPENSE)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING
    )
    label = models.CharField(max_length=200, blank=True)
    category = models.CharField(max_length=80, blank=True)
    amount_xof = models.DecimalField(max_digits=14, decimal_places=0)
    cash_account = models.ForeignKey(
        "treasury.CashAccount",
        on_delete=models.PROTECT,
        related_name="spending_requests",
    )
    employee = models.ForeignKey(
        "employees.Employee",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="spending_requests",
    )
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="spending_requests",
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="spending_decisions",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.CharField(max_length=255, blank=True)
    transaction = models.ForeignKey(
        "treasury.FinancialTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="spending_requests",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["farm", "status"])]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.amount_xof} ({self.status})"
