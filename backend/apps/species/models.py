from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class Species(UUIDModel, TimeStampedModel):
    """Reference species shared across farms (bovins, ovins, …)."""

    class Code(models.TextChoices):
        CATTLE = "CATTLE", "Bovins"
        SHEEP = "SHEEP", "Ovins"
        GOAT = "GOAT", "Caprins"
        POULTRY = "POULTRY", "Volailles"

    code = models.CharField(max_length=30, unique=True, choices=Code.choices)
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name_plural = "species"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Breed(UUIDModel, TimeStampedModel):
    """Breed belonging to a species; farm-scoped custom breeds allowed."""

    farm = models.ForeignKey(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="breeds",
        null=True,
        blank=True,
        help_text="Null = race système partagée. Sinon race propre à la ferme.",
    )
    species = models.ForeignKey(
        Species, on_delete=models.PROTECT, related_name="breeds"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    characteristics = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["species__name", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "species", "code"],
                name="uniq_breed_code_per_farm_species",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.species})"
