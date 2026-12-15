from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class Animal(UUIDModel, TimeStampedModel):
    class Sex(models.TextChoices):
        MALE = "MALE", "Mâle"
        FEMALE = "FEMALE", "Femelle"
        UNKNOWN = "UNKNOWN", "Inconnu"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Actif"
        SICK = "SICK", "Malade"
        QUARANTINE = "QUARANTINE", "En quarantaine"
        SOLD = "SOLD", "Vendu"
        DEAD = "DEAD", "Mort"
        TRANSFERRED = "TRANSFERRED", "Transféré"
        ARCHIVED = "ARCHIVED", "Archivé"
        OTHER = "OTHER", "Autre"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="animals"
    )
    internal_id = models.CharField(max_length=50)
    tag_number = models.CharField(max_length=80, blank=True)
    name = models.CharField(max_length=120, blank=True)
    species = models.ForeignKey(
        "species.Species", on_delete=models.PROTECT, related_name="animals"
    )
    breed = models.ForeignKey(
        "species.Breed",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="animals",
    )
    sex = models.CharField(max_length=20, choices=Sex.choices, default=Sex.UNKNOWN)
    birth_date = models.DateField(null=True, blank=True)
    estimated_age_months = models.PositiveIntegerField(null=True, blank=True)
    origin = models.CharField(max_length=200, blank=True)
    acquisition_date = models.DateField(null=True, blank=True)
    acquisition_price = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    initial_weight_kg = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    current_weight_kg = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    photo = models.ImageField(upload_to="animals/photos/", blank=True, null=True)
    sire = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="offspring_as_sire",
    )
    dam = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="offspring_as_dam",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="animals",
    )
    enclosure_label = models.CharField(
        max_length=120,
        blank=True,
        help_text="Libellé temporaire d'enclos (module installations plus tard).",
    )
    observations = models.TextField(blank=True)
    is_archived = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_animals",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "internal_id"],
                name="uniq_animal_internal_id_per_farm",
            ),
        ]
        indexes = [
            models.Index(fields=["farm", "status"]),
            models.Index(fields=["farm", "species"]),
            models.Index(fields=["farm", "tag_number"]),
        ]

    def __str__(self) -> str:
        return self.tag_number or self.internal_id or str(self.id)


class WeightRecord(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="weight_records"
    )
    animal = models.ForeignKey(
        Animal, on_delete=models.CASCADE, related_name="weight_records"
    )
    recorded_at = models.DateField()
    weight_kg = models.DecimalField(max_digits=10, decimal_places=2)
    notes = models.CharField(max_length=255, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-recorded_at", "-created_at"]
