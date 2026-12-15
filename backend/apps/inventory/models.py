from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class InventoryItem(UUIDModel, TimeStampedModel):
    class Category(models.TextChoices):
        FEED = "FEED", "Aliments"
        MEDICINE = "MEDICINE", "Médicaments"
        VACCINE = "VACCINE", "Vaccins"
        VET_MATERIAL = "VET_MATERIAL", "Matériel vétérinaire"
        EQUIPMENT = "EQUIPMENT", "Équipements"
        LIVESTOCK_MATERIAL = "LIVESTOCK_MATERIAL", "Matériel d'élevage"
        CLEANING = "CLEANING", "Produits de nettoyage"
        AGRICULTURAL = "AGRICULTURAL", "Produits agricoles"
        OTHER = "OTHER", "Autres"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="inventory_items"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=200)
    category = models.CharField(
        max_length=30, choices=Category.choices, default=Category.OTHER
    )
    unit = models.CharField(max_length=30, default="unité")
    quantity_on_hand = models.DecimalField(
        max_digits=14, decimal_places=3, default=Decimal("0")
    )
    alert_threshold = models.DecimalField(
        max_digits=14, decimal_places=3, default=Decimal("0")
    )
    indicative_purchase_price = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    location = models.CharField(max_length=150, blank=True)
    usual_supplier_name = models.CharField(max_length=200, blank=True)
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_inventory_code_per_farm"
            ),
        ]
        indexes = [
            models.Index(fields=["farm", "category"]),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"

    @property
    def is_low_stock(self) -> bool:
        return self.quantity_on_hand <= self.alert_threshold


class StockMovement(UUIDModel, TimeStampedModel):
    class MovementType(models.TextChoices):
        IN = "IN", "Entrée"
        OUT = "OUT", "Sortie"
        INVENTORY = "INVENTORY", "Inventaire"
        ADJUSTMENT = "ADJUSTMENT", "Ajustement"
        TRANSFER = "TRANSFER", "Transfert"
        RETURN = "RETURN", "Retour"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="stock_movements"
    )
    item = models.ForeignKey(
        InventoryItem, on_delete=models.PROTECT, related_name="movements"
    )
    movement_type = models.CharField(max_length=20, choices=MovementType.choices)
    quantity = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        help_text="Quantité absolue ; le signe est déduit du type.",
    )
    quantity_delta = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        help_text="Delta appliqué au stock (peut être négatif).",
    )
    quantity_after = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cost_xof = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    reference = models.CharField(max_length=120, blank=True)
    location_from = models.CharField(max_length=150, blank=True)
    location_to = models.CharField(max_length=150, blank=True)
    reason = models.CharField(max_length=255, blank=True)
    notes = models.TextField(blank=True)
    moved_at = models.DateTimeField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="stock_movements",
    )

    class Meta:
        ordering = ["-moved_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "moved_at"]),
            models.Index(fields=["farm", "movement_type"]),
        ]
