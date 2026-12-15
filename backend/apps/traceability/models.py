from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class TraceCertificate(UUIDModel, TimeStampedModel):
    """Certificat de traçabilité figé (origine → élevage → vente)."""

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="trace_certificates"
    )
    number = models.CharField(max_length=40)
    animal = models.ForeignKey(
        "livestock.Animal",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="trace_certificates",
    )
    batch = models.ForeignKey(
        "batches.AnimalBatch",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="trace_certificates",
    )
    customer = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="trace_certificates",
    )
    sales_order = models.ForeignKey(
        "sales.SalesOrder",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="trace_certificates",
    )
    issued_at = models.DateField()
    notes = models.TextField(blank=True)
    snapshot = models.JSONField(
        default=dict,
        help_text="Dossier de traçabilité figé à l’émission (timeline + métadonnées).",
    )
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="trace_certificates_issued",
    )

    class Meta:
        ordering = ["-issued_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_trace_certificate_number"
            ),
        ]
        indexes = [
            models.Index(fields=["farm", "issued_at"]),
        ]

    def __str__(self) -> str:
        return self.number
