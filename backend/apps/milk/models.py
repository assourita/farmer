from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel

ZERO = Decimal("0")


class MilkCollection(UUIDModel, TimeStampedModel):
    """Traite du matin ou du soir : une vache, un lot, ou tout le troupeau d'une espèce."""

    class Session(models.TextChoices):
        MORNING = "MORNING", "Matin"
        EVENING = "EVENING", "Soir"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="milk_collections"
    )
    collected_at = models.DateField()
    session = models.CharField(
        max_length=10, choices=Session.choices, default=Session.MORNING
    )
    species = models.ForeignKey(
        "species.Species", on_delete=models.PROTECT, related_name="milk_collections"
    )
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="milk_collections",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="milk_collections",
    )
    animals_milked = models.PositiveIntegerField(
        null=True, blank=True, help_text="Nombre de femelles traites."
    )
    quantity_l = models.DecimalField(
        max_digits=10, decimal_places=2, help_text="Litres traits (brut)."
    )
    home_use_l = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=ZERO,
        help_text="Litres gardés pour la famille, le berger ou les petits.",
    )
    lost_l = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=ZERO,
        help_text="Litres tournés, renversés ou impropres à la vente.",
    )
    notes = models.TextField(blank=True)
    stock_movement = models.ForeignKey(
        "inventory.StockMovement",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="milk_collections",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="milk_collections_created",
    )

    class Meta:
        ordering = ["-collected_at", "-created_at"]
        indexes = [models.Index(fields=["farm", "collected_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["animal", "collected_at", "session"],
                condition=models.Q(animal__isnull=False),
                name="uniq_milk_per_animal_session",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.collected_at} {self.session} — {self.quantity_l} L"

    @property
    def net_l(self) -> Decimal:
        """Litres mis en stock pour la vente."""
        return max(ZERO, self.quantity_l - self.home_use_l - self.lost_l)
