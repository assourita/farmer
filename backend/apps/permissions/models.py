import uuid

from django.db import models


class Permission(models.Model):
    """Fine-grained permission code used by farm roles."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return self.code


class Role(models.Model):
    """
    Farm-scoped role. Platform SaaS admin is separate (User.is_platform_admin).
    Financial approval is reserved for the farm manager role code.
    """

    class SystemCode(models.TextChoices):
        OWNER = "OWNER", "Propriétaire"
        ADMIN = "ADMIN", "Administrateur"
        FARM_MANAGER = "FARM_MANAGER", "Gérant de ferme"
        LIVESTOCK_MANAGER = "LIVESTOCK_MANAGER", "Responsable d'élevage"
        VET = "VET", "Vétérinaire"
        STOREKEEPER = "STOREKEEPER", "Magasinier"
        ACCOUNTANT = "ACCOUNTANT", "Comptable"
        SALES = "SALES", "Commercial"
        EMPLOYEE = "EMPLOYEE", "Employé / Ouvrier"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    farm = models.ForeignKey(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="roles",
        null=True,
        blank=True,
        help_text="Null = rôle modèle système réutilisable à la création d'une ferme.",
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    is_system = models.BooleanField(default=False)
    can_approve_financial = models.BooleanField(
        default=False,
        help_text="Seul le gérant doit avoir True. Règle métier non contournable.",
    )
    permissions = models.ManyToManyField(Permission, blank=True, related_name="roles")

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"],
                name="uniq_role_code_per_farm",
            ),
        ]

    def __str__(self) -> str:
        scope = self.farm_id or "system"
        return f"{self.code} ({scope})"

    def save(self, *args, **kwargs):
        # Hard rule: only FARM_MANAGER may approve financial commitments.
        if self.code == self.SystemCode.FARM_MANAGER:
            self.can_approve_financial = True
        else:
            self.can_approve_financial = False
        super().save(*args, **kwargs)
