from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class SyncOperation(UUIDModel, TimeStampedModel):
    """Idempotent log of client offline operations applied on the server."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        SYNCING = "SYNCING", "En cours"
        SYNCED = "SYNCED", "Synchronisé"
        FAILED = "FAILED", "Échoué"
        CONFLICT = "CONFLICT", "Conflit"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="sync_operations"
    )
    client_operation_id = models.UUIDField(
        help_text="UUID généré côté mobile — clé d'idempotence."
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sync_operations",
    )
    operation_type = models.CharField(max_length=80)
    payload = models.JSONField(default=dict)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.SYNCED
    )
    result = models.JSONField(default=dict, blank=True)
    error_message = models.TextField(blank=True)
    client_created_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "client_operation_id"],
                name="uniq_sync_op_per_farm_client_id",
            ),
        ]
        indexes = [
            models.Index(fields=["farm", "status"]),
            models.Index(fields=["operation_type"]),
        ]
