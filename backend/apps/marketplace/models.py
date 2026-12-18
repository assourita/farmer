"""Marché : une ferme publie un lot à vendre, les acheteurs font des offres."""

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class MarketListing(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "En vente"
        RESERVED = "RESERVED", "Réservé"
        CLOSED = "CLOSED", "Clos"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="market_listings")
    batch = models.ForeignKey(
        "batches.AnimalBatch", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    species = models.ForeignKey(
        "species.Species", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    quantity = models.PositiveIntegerField()
    unit = models.CharField(max_length=30, default="tête")
    unit_price_xof = models.DecimalField(max_digits=12, decimal_places=0)
    average_weight_kg = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    region = models.CharField(max_length=120, blank=True)
    available_from = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ("-created_at",)


class MarketOffer(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        NEW = "NEW", "Nouvelle"
        ACCEPTED = "ACCEPTED", "Acceptée"
        REJECTED = "REJECTED", "Refusée"

    listing = models.ForeignKey(MarketListing, on_delete=models.CASCADE, related_name="offers")
    buyer_name = models.CharField(max_length=150)
    buyer_phone = models.CharField(max_length=32)
    quantity = models.PositiveIntegerField()
    unit_price_xof = models.DecimalField(max_digits=12, decimal_places=0)
    message = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    answered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-created_at",)

    @property
    def total_xof(self):
        return self.quantity * self.unit_price_xof
