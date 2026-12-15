from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class CashAccount(UUIDModel, TimeStampedModel):
    class AccountType(models.TextChoices):
        CASH = "CASH", "Caisse physique"
        BANK = "BANK", "Compte bancaire"
        MOBILE_MONEY = "MOBILE_MONEY", "Compte Mobile Money"
        OTHER = "OTHER", "Autre"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="cash_accounts"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    account_type = models.CharField(
        max_length=20, choices=AccountType.choices, default=AccountType.CASH
    )
    currency = models.CharField(max_length=3, default="XOF")
    balance_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_cash_account_code_per_farm"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"


class FinancialTransaction(UUIDModel, TimeStampedModel):
    class TxType(models.TextChoices):
        IN = "IN", "Entrée"
        OUT = "OUT", "Sortie"
        TRANSFER = "TRANSFER", "Transfert"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="financial_transactions"
    )
    account = models.ForeignKey(
        CashAccount, on_delete=models.PROTECT, related_name="transactions"
    )
    counterparty_account = models.ForeignKey(
        CashAccount,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="counterparty_transactions",
    )
    tx_type = models.CharField(max_length=20, choices=TxType.choices)
    amount_xof = models.DecimalField(max_digits=14, decimal_places=0)
    balance_after_xof = models.DecimalField(max_digits=14, decimal_places=0)
    category = models.CharField(max_length=80, blank=True)
    payment = models.ForeignKey(
        "payments.Payment",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="treasury_transactions",
    )
    reference = models.CharField(max_length=120, blank=True)
    notes = models.TextField(blank=True)
    occurred_at = models.DateTimeField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-occurred_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "occurred_at"]),
        ]
