from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class DailyReport(UUIDModel, TimeStampedModel):
    """Rapport d'un employé (groupe WhatsApp, appel, oral) saisi par le gérant."""

    class Activity(models.TextChoices):
        EGGS = "EGGS", "Œufs et volaille"
        MILK = "MILK", "Lait"
        LIVESTOCK = "LIVESTOCK", "Troupeau"
        HEALTH = "HEALTH", "Santé"
        FEED = "FEED", "Aliment et stock"
        SALES = "SALES", "Ventes et livraisons"
        OTHER = "OTHER", "Autre"

    class Status(models.TextChoices):
        TO_CHECK = "TO_CHECK", "À vérifier"
        VALIDATED = "VALIDATED", "Validé"
        CORRECTED = "CORRECTED", "Corrigé"

    class Source(models.TextChoices):
        WHATSAPP = "WHATSAPP", "Groupe WhatsApp"
        PHONE = "PHONE", "Appel"
        ORAL = "ORAL", "De vive voix"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="daily_reports"
    )
    reported_at = models.DateTimeField(help_text="Date et heure du rapport de l'employé.")
    activity = models.CharField(
        max_length=20, choices=Activity.choices, default=Activity.OTHER
    )
    source = models.CharField(
        max_length=20, choices=Source.choices, default=Source.WHATSAPP
    )
    reporter_name = models.CharField(max_length=150)
    employee = models.ForeignKey(
        "employees.Employee",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="daily_reports",
    )
    content = models.TextField()
    photo = models.ImageField(upload_to="journal/%Y/%m/", blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.TO_CHECK
    )
    recorded = models.JSONField(
        default=list,
        blank=True,
        help_text="Lignes du rapport déjà enregistrées dans les modules.",
    )
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="daily_reports_entered",
    )
    checked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="daily_reports_checked",
    )
    checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-reported_at", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "reported_at"]),
            models.Index(fields=["farm", "status"]),
        ]

    def __str__(self) -> str:
        return f"{self.reported_at:%d/%m/%Y} {self.reporter_name}"


class DailyReportChange(UUIDModel, TimeStampedModel):
    """Trace de chaque correction : l'ancien texte n'est jamais perdu."""

    report = models.ForeignKey(
        DailyReport, on_delete=models.CASCADE, related_name="changes"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    status = models.CharField(max_length=20, choices=DailyReport.Status.choices)
    previous_content = models.TextField(blank=True)
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["created_at"]
