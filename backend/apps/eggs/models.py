from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel

DEFAULT_EGGS_PER_TRAY = 30


class EggCollection(UUIDModel, TimeStampedModel):
    """Collecte journalière d'œufs rattachée à un lot de volailles."""

    class UnitMode(models.TextChoices):
        EGG = "EGG", "Œufs"
        TRAY = "TRAY", "Plateaux"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="egg_collections"
    )
    collected_at = models.DateField()
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        related_name="egg_collections",
    )
    building = models.ForeignKey(
        "facilities.Building",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="egg_collections",
    )
    unit_mode = models.CharField(
        max_length=8, choices=UnitMode.choices, default=UnitMode.EGG
    )
    trays_count = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Nombre de plateaux si unit_mode=TRAY.",
    )
    quantity = models.PositiveIntegerField(
        help_text="Œufs collectés (brut), toujours en unité œuf."
    )
    broken = models.PositiveIntegerField(
        default=0, help_text="Œufs cassés (non mis en stock)."
    )
    # Calibres optionnels : {"S": 10, "M": 50, "L": 80, "XL": 20, "REJECT": 5}
    grades = models.JSONField(default=dict, blank=True)
    notes = models.TextField(blank=True)
    stock_movement = models.ForeignKey(
        "inventory.StockMovement",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="egg_collections",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="egg_collections_created",
    )

    class Meta:
        ordering = ["-collected_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "collected_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.collected_at} — {self.quantity} œufs ({self.batch_id})"

    @property
    def net_quantity(self) -> int:
        return max(0, int(self.quantity) - int(self.broken or 0))


class FeedConsumption(UUIDModel, TimeStampedModel):
    """Sortie d'aliment liée à un lot (aviculture / élevage)."""

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="feed_consumptions"
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        related_name="feed_consumptions",
    )
    item = models.ForeignKey(
        "inventory.InventoryItem",
        on_delete=models.PROTECT,
        related_name="feed_consumptions",
    )
    quantity = models.DecimalField(max_digits=14, decimal_places=3)
    unit_cost_xof = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    total_cost_xof = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    consumed_at = models.DateField()
    notes = models.TextField(blank=True)
    stock_movement = models.ForeignKey(
        "inventory.StockMovement",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="feed_consumptions",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="feed_consumptions_created",
    )

    class Meta:
        ordering = ["-consumed_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "consumed_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.consumed_at} — {self.quantity} ({self.batch_id})"
