from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class FacilityZone(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="zones"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_zone_code_per_farm"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"


class Building(UUIDModel, TimeStampedModel):
    class BuildingType(models.TextChoices):
        BARN = "BARN", "Étable / hangar"
        POULTRY_HOUSE = "POULTRY_HOUSE", "Poulailler"
        STORE = "STORE", "Magasin"
        QUARANTINE = "QUARANTINE", "Quarantaine"
        OTHER = "OTHER", "Autre"

    class Condition(models.TextChoices):
        GOOD = "GOOD", "Bon"
        AVERAGE = "AVERAGE", "Moyen"
        POOR = "POOR", "Mauvais"
        UNDER_REPAIR = "UNDER_REPAIR", "En réparation"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="buildings"
    )
    zone = models.ForeignKey(
        FacilityZone,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="buildings",
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    building_type = models.CharField(
        max_length=30, choices=BuildingType.choices, default=BuildingType.OTHER
    )
    capacity = models.PositiveIntegerField(null=True, blank=True)
    condition = models.CharField(
        max_length=20, choices=Condition.choices, default=Condition.GOOD
    )
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_buildings",
    )
    observations = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_building_code_per_farm"
            ),
        ]

    @classmethod
    def match(cls, *, farm, label: str):
        """Bâtiment dont le code ou le nom correspond à un libellé libre."""

        def norm(value):
            return "".join(ch for ch in (value or "").lower() if ch.isalnum())

        key = norm(label)
        if not key:
            return None
        for building in cls.objects.filter(farm=farm, is_active=True):
            if key in (norm(building.code), norm(building.name)):
                return building
        return None

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"


class Enclosure(UUIDModel, TimeStampedModel):
    class EnclosureType(models.TextChoices):
        PEN = "PEN", "Enclos"
        PADDOCK = "PADDOCK", "Parc"
        CAGE = "CAGE", "Cage"
        STALL = "STALL", "Box"
        OTHER = "OTHER", "Autre"

    class Condition(models.TextChoices):
        GOOD = "GOOD", "Bon"
        AVERAGE = "AVERAGE", "Moyen"
        POOR = "POOR", "Mauvais"
        UNDER_REPAIR = "UNDER_REPAIR", "En réparation"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="enclosures"
    )
    building = models.ForeignKey(
        Building,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="enclosures",
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    enclosure_type = models.CharField(
        max_length=20, choices=EnclosureType.choices, default=EnclosureType.PEN
    )
    capacity = models.PositiveIntegerField(null=True, blank=True)
    current_occupancy = models.PositiveIntegerField(default=0)
    allowed_species = models.ManyToManyField(
        "species.Species", blank=True, related_name="enclosures"
    )
    condition = models.CharField(
        max_length=20, choices=Condition.choices, default=Condition.GOOD
    )
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_enclosures",
    )
    observations = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_enclosure_code_per_farm"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"
