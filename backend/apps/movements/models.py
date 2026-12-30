from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class AnimalMovement(UUIDModel, TimeStampedModel):
    class MovementType(models.TextChoices):
        ENCLOSURE_TRANSFER = "ENCLOSURE_TRANSFER", "Transfert entre enclos"
        BUILDING_TRANSFER = "BUILDING_TRANSFER", "Transfert entre bâtiments"
        BATCH_CHANGE = "BATCH_CHANGE", "Changement de lot"
        FARM_ENTRY = "FARM_ENTRY", "Entrée dans la ferme"
        FARM_EXIT = "FARM_EXIT", "Sortie de la ferme"
        TRANSHUMANCE_OUT = "TRANSHUMANCE_OUT", "Départ en transhumance"
        TRANSHUMANCE_IN = "TRANSHUMANCE_IN", "Retour de transhumance"
        SALE = "SALE", "Vente"
        DEATH = "DEATH", "Décès"
        BIRTH = "BIRTH", "Naissance"
        OTHER = "OTHER", "Autre"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="animal_movements"
    )
    movement_type = models.CharField(max_length=30, choices=MovementType.choices)
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="movements",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="movements",
    )
    quantity = models.PositiveIntegerField(default=1)
    origin = models.CharField(max_length=200, blank=True)
    destination = models.CharField(max_length=200, blank=True)
    moved_at = models.DateTimeField()
    reason = models.CharField(max_length=255, blank=True)
    comment = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_movements",
    )

    class Meta:
        ordering = ["-moved_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "movement_type"]),
            models.Index(fields=["farm", "moved_at"]),
        ]

    def __str__(self) -> str:
        target = self.animal_id or self.batch_id
        return f"{self.movement_type} — {target}"
