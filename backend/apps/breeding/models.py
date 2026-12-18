"""Plan d'élevage automatique, économie des lots et suivi Tabaski."""

from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class PlannedAction(UUIDModel, TimeStampedModel):
    """Action prévue pour un lot : vaccin, pesée, traitement, réforme / vente."""

    class Kind(models.TextChoices):
        VACCINE = "VACCINE", "Vaccin"
        TREATMENT = "TREATMENT", "Traitement"
        WEIGHING = "WEIGHING", "Pesée"
        CULL = "CULL", "Réforme / vente"
        OTHER = "OTHER", "Autre"

    class Status(models.TextChoices):
        PENDING = "PENDING", "À faire"
        DONE = "DONE", "Fait"
        SKIPPED = "SKIPPED", "Annulé"

    class Source(models.TextChoices):
        TEMPLATE = "TEMPLATE", "Modèle de l'espèce"
        PROTOCOL = "PROTOCOL", "Protocole de la ferme"
        MANUAL = "MANUAL", "Ajout manuel"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="planned_actions")
    batch = models.ForeignKey(
        "batches.AnimalBatch", on_delete=models.CASCADE, related_name="planned_actions"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    label = models.CharField(max_length=200)
    due_date = models.DateField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.TEMPLATE)
    protocol = models.ForeignKey(
        "health.VaccinationProtocol", on_delete=models.SET_NULL, null=True, blank=True
    )
    done_at = models.DateTimeField(null=True, blank=True)
    done_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    notes = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ("due_date", "kind")
        indexes = [models.Index(fields=["farm", "status", "due_date"])]

    def __str__(self):
        return f"{self.batch_id} · {self.label} ({self.due_date})"


class BatchEconomics(TimeStampedModel):
    """Coûts hors aliment et soins (achat des sujets, divers) et marge visée."""

    batch = models.OneToOneField(
        "batches.AnimalBatch", on_delete=models.CASCADE, primary_key=True, related_name="economics"
    )
    acquisition_cost_xof = models.DecimalField(max_digits=14, decimal_places=0, default=0)
    other_costs_xof = models.DecimalField(max_digits=14, decimal_places=0, default=0)
    target_margin_pct = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("20"))


class TabaskiRam(UUIDModel, TimeStampedModel):
    """Bélier préparé pour la Tabaski : poids visé, prix demandé."""

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="tabaski_rams")
    animal = models.OneToOneField(
        "livestock.Animal", on_delete=models.CASCADE, related_name="tabaski"
    )
    target_weight_kg = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    target_date = models.DateField(null=True, blank=True)
    asking_price_xof = models.DecimalField(max_digits=12, decimal_places=0, default=0)
    notes = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ("animal__internal_id",)


class TabaskiReservation(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        RESERVED = "RESERVED", "Réservé"
        PAID = "PAID", "Soldé"
        DELIVERED = "DELIVERED", "Remis"
        CANCELLED = "CANCELLED", "Annulé"

    ACTIVE = (Status.RESERVED, Status.PAID, Status.DELIVERED)

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.CASCADE, related_name="tabaski_reservations"
    )
    ram = models.ForeignKey(TabaskiRam, on_delete=models.CASCADE, related_name="reservations")
    customer_name = models.CharField(max_length=150)
    customer_phone = models.CharField(max_length=32, blank=True)
    partner = models.ForeignKey(
        "partners.BusinessPartner", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    agreed_price_xof = models.DecimalField(max_digits=12, decimal_places=0)
    deposit_xof = models.DecimalField(max_digits=12, decimal_places=0, default=0)
    pickup_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.RESERVED)
    notes = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ("-created_at",)

    @property
    def balance_xof(self):
        return max(Decimal(self.agreed_price_xof) - Decimal(self.deposit_xof), Decimal("0"))
