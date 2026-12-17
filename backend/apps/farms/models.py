import secrets
import uuid

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


def generate_farm_code() -> str:
    return f"FM-{secrets.token_hex(3).upper()}"


class Farm(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspendue"
        ARCHIVED = "ARCHIVED", "Archivée"

    class ExploitationType(models.TextChoices):
        CATTLE = "CATTLE", "Élevage bovin"
        SHEEP = "SHEEP", "Élevage ovin"
        GOAT = "GOAT", "Élevage caprin"
        POULTRY = "POULTRY", "Aviculture"
        MIXED = "MIXED", "Exploitation mixte"
        OTHER = "OTHER", "Autre"

    class OwnerKind(models.TextChoices):
        INDIVIDUAL = "INDIVIDUAL", "Individuel"
        COMPANY = "COMPANY", "Entreprise"

    class AreaUnit(models.TextChoices):
        HA = "HA", "Hectare"
        M2 = "M2", "m²"

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    code = models.CharField(max_length=32, unique=True, blank=True)
    description = models.TextField(blank=True)
    logo = models.ImageField(upload_to="farms/logos/", blank=True, null=True)
    exploitation_type = models.CharField(
        max_length=20,
        choices=ExploitationType.choices,
        default=ExploitationType.MIXED,
    )
    founded_at = models.DateField(null=True, blank=True)

    address = models.CharField(max_length=255, blank=True)
    country = models.CharField(max_length=2, default="ML")
    region = models.CharField(max_length=120, blank=True)
    cercle = models.CharField(max_length=120, blank=True)
    commune = models.CharField(max_length=120, blank=True)
    locality = models.CharField(max_length=120, blank=True)
    city = models.CharField(max_length=120, blank=True)
    latitude = models.DecimalField(
        max_digits=9, decimal_places=6, null=True, blank=True
    )
    longitude = models.DecimalField(
        max_digits=9, decimal_places=6, null=True, blank=True
    )
    area_value = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    area_unit = models.CharField(
        max_length=4, choices=AreaUnit.choices, default=AreaUnit.HA, blank=True
    )

    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    manager_name = models.CharField(max_length=150, blank=True)

    owner_full_name = models.CharField(max_length=200, blank=True)
    owner_phone = models.CharField(max_length=32, blank=True)
    owner_phone_secondary = models.CharField(max_length=32, blank=True)
    owner_email = models.EmailField(blank=True)
    owner_address = models.CharField(max_length=255, blank=True)
    owner_kind = models.CharField(
        max_length=20,
        choices=OwnerKind.choices,
        default=OwnerKind.INDIVIDUAL,
    )
    company_name = models.CharField(max_length=200, blank=True)
    legal_rep_name = models.CharField(max_length=200, blank=True)
    registration_number = models.CharField(max_length=120, blank=True)
    tax_id = models.CharField(max_length=120, blank=True)

    # Caractéristiques (étape 4, optionnelle)
    species = models.JSONField(default=list, blank=True)
    approx_animals = models.PositiveIntegerField(null=True, blank=True)
    buildings_total = models.PositiveIntegerField(null=True, blank=True)
    buildings_livestock = models.PositiveIntegerField(null=True, blank=True)
    workers_count = models.PositiveIntegerField(null=True, blank=True)
    activities_primary = models.JSONField(default=list, blank=True)
    activities_secondary = models.JSONField(default=list, blank=True)

    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    has_lifetime_license = models.BooleanField(
        default=False,
        help_text="True pour la ferme familiale (licence permanente).",
    )

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        if not self.code:
            self.ensure_unique_code()
            if kwargs.get("update_fields") is not None:
                kwargs["update_fields"] = {*kwargs["update_fields"], "code"}
        super().save(*args, **kwargs)

    def ensure_unique_code(self) -> None:
        if self.code:
            return
        for _ in range(20):
            code = generate_farm_code()
            if not Farm.objects.filter(code=code).exists():
                self.code = code
                return
        self.code = f"FM-{uuid.uuid4().hex[:8].upper()}"


class FarmSettings(UUIDModel, TimeStampedModel):
    farm = models.OneToOneField(
        Farm, on_delete=models.CASCADE, related_name="settings"
    )
    currency = models.CharField(max_length=8, default="XOF")
    language = models.CharField(max_length=8, default="fr")
    country = models.CharField(max_length=2, default="ML")
    timezone = models.CharField(max_length=64, default="Africa/Bamako")
    date_format = models.CharField(max_length=32, default="DD/MM/YYYY")
    payment_methods = models.JSONField(
        default=list,
        blank=True,
        help_text="Ex. CASH, MOBILE_MONEY, BANK, CHECK",
    )
    invoice_numbering_auto = models.BooleanField(default=True)
    quote_numbering_auto = models.BooleanField(default=True)
    eggs_per_tray = models.PositiveIntegerField(
        default=30,
        help_text="Conversion plateau → œufs (défaut Mali : 30).",
    )

    def __str__(self) -> str:
        return f"Settings {self.farm_id}"


class FarmMembership(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="farm_memberships",
    )
    # Rôle principal (affichage / rétrocompat). Les permissions = union de `roles`.
    role = models.ForeignKey(
        "farm_permissions.Role",
        on_delete=models.PROTECT,
        related_name="memberships",
    )
    roles = models.ManyToManyField(
        "farm_permissions.Role",
        blank=True,
        related_name="assigned_memberships",
        help_text="Cumul de rôles fonctionnels sur la ferme.",
    )
    is_active = models.BooleanField(default=True)
    is_default = models.BooleanField(
        default=False,
        help_text="Ferme active par défaut pour cet utilisateur.",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "user"],
                name="uniq_membership_per_farm_user",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} @ {self.farm_id} ({self.role.code})"

    def sync_primary_role(self) -> None:
        """Keep FK `role` aligned with M2M (prefer FARM_MANAGER if present)."""
        codes = list(self.roles.values_list("code", flat=True))
        if not codes and self.role_id:
            self.roles.add(self.role)
            return
        manager = self.roles.filter(code="FARM_MANAGER").first()
        if manager:
            if self.role_id != manager.id:
                self.role = manager
                self.save(update_fields=["role", "updated_at"])
            return
        first = self.roles.first()
        if first and self.role_id != first.id:
            self.role = first
            self.save(update_fields=["role", "updated_at"])
