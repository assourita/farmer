from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class HealthRecord(UUIDModel, TimeStampedModel):
    class RecordType(models.TextChoices):
        OBSERVATION = "OBSERVATION", "Observation"
        DISEASE = "DISEASE", "Maladie"
        CONSULTATION = "CONSULTATION", "Consultation"
        TREATMENT = "TREATMENT", "Traitement"
        VACCINATION = "VACCINATION", "Vaccination"
        INTERVENTION = "INTERVENTION", "Intervention"

    class ValidationStatus(models.TextChoices):
        PENDING = "PENDING", "En attente de validation"
        VALIDATED = "VALIDATED", "Validé"
        REJECTED = "REJECTED", "Rejeté"

    # Types saisissables directement par un ouvrier (sans validation).
    DIRECT_TYPES = {RecordType.OBSERVATION}
    # Types sensibles : validation responsable / vétérinaire requise si non clinicien.
    SENSITIVE_TYPES = {
        RecordType.DISEASE,
        RecordType.CONSULTATION,
        RecordType.TREATMENT,
        RecordType.VACCINATION,
        RecordType.INTERVENTION,
    }

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="health_records"
    )
    record_type = models.CharField(max_length=20, choices=RecordType.choices)
    validation_status = models.CharField(
        max_length=20,
        choices=ValidationStatus.choices,
        default=ValidationStatus.VALIDATED,
    )
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="health_records",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="health_records",
    )
    recorded_at = models.DateField()
    diagnosis = models.CharField(max_length=255, blank=True)
    symptoms = models.TextField(blank=True)
    medication = models.CharField(max_length=255, blank=True)
    dosage = models.CharField(max_length=120, blank=True)
    duration_days = models.PositiveIntegerField(null=True, blank=True)
    cost_xof = models.DecimalField(
        max_digits=14, decimal_places=0, null=True, blank=True
    )
    next_action_at = models.DateField(
        null=True, blank=True, help_text="Rappel / prochaine intervention."
    )
    protocol = models.ForeignKey(
        "health.VaccinationProtocol",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="health_records",
    )
    observations = models.TextField(blank=True)
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="health_records",
    )
    reported_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="health_reports",
    )
    validated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="health_validations",
    )
    validated_at = models.DateTimeField(null=True, blank=True)
    validation_note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-recorded_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "record_type"]),
            models.Index(fields=["farm", "next_action_at"]),
            models.Index(fields=["farm", "validation_status"]),
        ]

    def __str__(self) -> str:
        return f"{self.record_type} @ {self.recorded_at}"


class VaccinationProtocol(UUIDModel, TimeStampedModel):
    class AppliesTo(models.TextChoices):
        ANIMAL = "ANIMAL", "Animaux individuels"
        BATCH = "BATCH", "Lots"
        BOTH = "BOTH", "Animaux et lots"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="vaccination_protocols"
    )
    species = models.ForeignKey(
        "species.Species", on_delete=models.PROTECT, related_name="vaccination_protocols"
    )
    name = models.CharField(max_length=150)
    interval_days = models.PositiveIntegerField(
        help_text="Jours après la dernière vaccination validée avant le prochain rappel."
    )
    first_due_days = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Jours après naissance (animal) ou formation (lot) pour la 1re dose.",
    )
    applies_to = models.CharField(
        max_length=20, choices=AppliesTo.choices, default=AppliesTo.BOTH
    )
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["species__name", "name"]
        indexes = [
            models.Index(fields=["farm", "species", "is_active"]),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.species})"


class HealthNotifyLog(UUIDModel, TimeStampedModel):
    class Channel(models.TextChoices):
        WHATSAPP = "WHATSAPP", "WhatsApp"
        SMS = "SMS", "SMS"

    class Status(models.TextChoices):
        PREPARED = "PREPARED", "Préparé"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="health_notify_logs"
    )
    channel = models.CharField(max_length=20, choices=Channel.choices)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PREPARED
    )
    target_phone = models.CharField(max_length=32)
    message = models.TextField()
    whatsapp_url = models.URLField(max_length=2000, blank=True)
    related_record = models.ForeignKey(
        HealthRecord,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notify_logs",
    )
    due_date = models.DateField(null=True, blank=True)
    label = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="health_notify_logs",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["farm", "channel", "created_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.channel} {self.target_phone} @ {self.created_at}"


class HealthPhoto(UUIDModel, TimeStampedModel):
    """Photo jointe à un acte sanitaire (plaie, symptôme, étiquette du produit)."""

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="health_photos")
    record = models.ForeignKey(HealthRecord, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(upload_to="health/photos/%Y/%m/")
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["created_at"]
