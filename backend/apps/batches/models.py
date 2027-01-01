from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class AnimalBatch(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Actif"
        CLOSED = "CLOSED", "Clos"
        SOLD = "SOLD", "Vendu"
        ARCHIVED = "ARCHIVED", "Archivé"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="animal_batches"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    species = models.ForeignKey(
        "species.Species", on_delete=models.PROTECT, related_name="batches"
    )
    breed = models.ForeignKey(
        "species.Breed",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="batches",
    )
    formed_at = models.DateField()
    initial_count = models.PositiveIntegerField(default=0)
    current_count = models.PositiveIntegerField(default=0)
    origin = models.CharField(max_length=200, blank=True)
    building = models.ForeignKey(
        "facilities.Building",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="batches",
        help_text="Un lot de volailles se repère par son bâtiment.",
    )
    enclosure_label = models.CharField(max_length=120, blank=True)
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_batches",
    )
    observations = models.TextField(blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )

    class Meta:
        ordering = ["-formed_at", "code"]
        verbose_name_plural = "animal batches"
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"],
                name="uniq_batch_code_per_farm",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"


class BatchEvent(UUIDModel, TimeStampedModel):
    """Trace entries/exits/births/deaths/sales affecting batch headcount."""

    class EventType(models.TextChoices):
        ENTRY = "ENTRY", "Entrée"
        EXIT = "EXIT", "Sortie"
        BIRTH = "BIRTH", "Naissance"
        DEATH = "DEATH", "Décès"
        SALE = "SALE", "Vente"
        ADJUSTMENT = "ADJUSTMENT", "Ajustement"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="batch_events"
    )
    batch = models.ForeignKey(
        AnimalBatch, on_delete=models.CASCADE, related_name="events"
    )
    event_type = models.CharField(max_length=20, choices=EventType.choices)
    quantity = models.IntegerField(help_text="Positif = entrée, négatif = sortie.")
    event_date = models.DateField()
    reason = models.CharField(max_length=255, blank=True)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-event_date", "-created_at"]
