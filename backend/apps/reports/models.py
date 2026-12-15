from django.conf import settings
from django.db import models

from apps.common.models import FarmScopedModel


class OwnerPeriodicReport(FarmScopedModel):
    """Rapport périodique du gérant destiné au propriétaire."""

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        SUBMITTED = "SUBMITTED", "Soumis"

    title = models.CharField(max_length=200)
    period_start = models.DateField()
    period_end = models.DateField()
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT
    )
    snapshot = models.JSONField(default=dict, blank=True)
    difficulties = models.TextField(blank=True)
    recommendations = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="owner_reports_authored",
    )
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-period_end", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "status", "period_end"]),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.period_start} → {self.period_end})"
