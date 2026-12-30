"""SaaS plans, licenses, subscriptions and payments — prices stay data-driven."""

from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStampedModel, UUIDModel


class SubscriptionPlan(UUIDModel, TimeStampedModel):
    """Commercial offer. Do not hardcode prices in business rules."""

    class BillingPeriod(models.TextChoices):
        MONTHLY = "MONTHLY", "Mensuel"
        YEARLY = "YEARLY", "Annuel"
        CUSTOM = "CUSTOM", "Personnalisé"

    code = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    billing_period = models.CharField(
        max_length=20, choices=BillingPeriod.choices, default=BillingPeriod.MONTHLY
    )
    price_xof = models.DecimalField(
        max_digits=14,
        decimal_places=0,
        default=Decimal("0"),
        help_text="Prix en FCFA (entier). Configurable, jamais codé en dur métier.",
    )
    currency = models.CharField(max_length=3, default="XOF")
    grace_period_days = models.PositiveIntegerField(default=7)
    max_users = models.PositiveIntegerField(null=True, blank=True)
    max_animals = models.PositiveIntegerField(null=True, blank=True)
    features = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class License(UUIDModel, TimeStampedModel):
    """
    Access entitlement for a farm.
    LIFETIME = permanent family-farm style license (no expiry, no recurring fee).
    """

    class LicenseType(models.TextChoices):
        LIFETIME = "LIFETIME", "Licence permanente"
        TRIAL = "TRIAL", "Essai"
        SUBSCRIPTION = "SUBSCRIPTION", "Liée à un abonnement"
        CUSTOM = "CUSTOM", "Personnalisée"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspendue"
        EXPIRED = "EXPIRED", "Expirée"
        REVOKED = "REVOKED", "Révoquée"

    farm = models.OneToOneField(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="license",
    )
    license_type = models.CharField(max_length=20, choices=LicenseType.choices)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    starts_at = models.DateTimeField(default=timezone.now)
    ends_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Null pour une licence LIFETIME.",
    )
    notes = models.TextField(blank=True)
    activated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="activated_licenses",
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.farm} — {self.license_type}/{self.status}"

    def clean(self):
        if self.license_type == self.LicenseType.LIFETIME and self.ends_at is not None:
            raise ValidationError(
                {"ends_at": "Une licence LIFETIME ne doit pas avoir de date d'expiration."}
            )
        if (
            self.license_type != self.LicenseType.LIFETIME
            and self.license_type != self.LicenseType.CUSTOM
            and self.ends_at is None
            and self.status == self.Status.ACTIVE
        ):
            # Trial/subscription should normally have an end; CUSTOM may be open-ended.
            if self.license_type == self.LicenseType.SUBSCRIPTION:
                raise ValidationError(
                    {"ends_at": "Une licence SUBSCRIPTION active nécessite une date de fin."}
                )

    def save(self, *args, **kwargs):
        if self.license_type == self.LicenseType.LIFETIME:
            self.ends_at = None
        self.full_clean()
        super().save(*args, **kwargs)
        # Keep denormalized flag in sync for fast checks.
        if self.farm_id:
            from apps.farms.models import Farm

            Farm.objects.filter(pk=self.farm_id).update(
                has_lifetime_license=(
                    self.license_type == self.LicenseType.LIFETIME
                    and self.status == self.Status.ACTIVE
                )
            )

    @property
    def is_lifetime(self) -> bool:
        return self.license_type == self.LicenseType.LIFETIME


class Subscription(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        TRIALING = "TRIALING", "Essai"
        ACTIVE = "ACTIVE", "Actif"
        PAST_DUE = "PAST_DUE", "En retard"
        GRACE = "GRACE", "Période de grâce"
        SUSPENDED = "SUSPENDED", "Suspendu"
        CANCELLED = "CANCELLED", "Annulé"
        EXPIRED = "EXPIRED", "Expiré"

    farm = models.ForeignKey(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="subscriptions",
    )
    plan = models.ForeignKey(
        SubscriptionPlan,
        on_delete=models.PROTECT,
        related_name="subscriptions",
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    starts_at = models.DateTimeField(default=timezone.now)
    ends_at = models.DateTimeField()
    grace_ends_at = models.DateTimeField(null=True, blank=True)
    auto_renew = models.BooleanField(default=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-starts_at"]

    def __str__(self) -> str:
        return f"{self.farm} — {self.plan.code} ({self.status})"


class SubscriptionPayment(UUIDModel, TimeStampedModel):
    """Manual SaaS payments recorded by platform admin (online later)."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        CONFIRMED = "CONFIRMED", "Confirmé"
        FAILED = "FAILED", "Échoué"
        REFUNDED = "REFUNDED", "Remboursé"

    class Method(models.TextChoices):
        CASH = "CASH", "Espèces"
        MOBILE_MONEY = "MOBILE_MONEY", "Mobile Money"
        BANK_TRANSFER = "BANK_TRANSFER", "Virement"
        CHECK = "CHECK", "Chèque"
        OTHER = "OTHER", "Autre"

    farm = models.ForeignKey(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="subscription_payments",
    )
    subscription = models.ForeignKey(
        Subscription,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments",
    )
    plan = models.ForeignKey(
        SubscriptionPlan,
        on_delete=models.PROTECT,
        related_name="payments",
        null=True,
        blank=True,
    )
    amount_xof = models.DecimalField(max_digits=14, decimal_places=0)
    duration_days = models.PositiveIntegerField(
        null=True, blank=True, help_text="Durée demandée par le propriétaire."
    )
    currency = models.CharField(max_length=3, default="XOF")
    method = models.CharField(
        max_length=20, choices=Method.choices, default=Method.CASH
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.CONFIRMED
    )
    paid_at = models.DateTimeField(default=timezone.now)
    reference = models.CharField(max_length=120, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recorded_subscription_payments",
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-paid_at"]

    def __str__(self) -> str:
        return f"{self.amount_xof} XOF — {self.farm} ({self.status})"
