from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class FarmBackup(UUIDModel, TimeStampedModel):
    """Snapshot JSON exportable / restaurable (additif) pour une ferme."""

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.CASCADE, related_name="backups"
    )
    label = models.CharField(max_length=150, blank=True)
    payload = models.JSONField(default=dict)
    animals_count = models.PositiveIntegerField(default=0)
    partners_count = models.PositiveIntegerField(default=0)
    inventory_count = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="farm_backups_created",
    )
    restored_at = models.DateTimeField(null=True, blank=True)
    restored_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="farm_backups_restored",
    )
    restore_report = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.label or f"Backup {self.created_at}"


class SupportTicket(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Ouvert"
        ANSWERED = "ANSWERED", "Répondu"
        CLOSED = "CLOSED", "Clos"

    class Category(models.TextChoices):
        TECHNIQUE = "TECHNIQUE", "Technique"
        METIER = "METIER", "Métier / usage"
        FACTURATION = "FACTURATION", "Facturation SaaS"
        AUTRE = "AUTRE", "Autre"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.CASCADE, related_name="support_tickets"
    )
    subject = models.CharField(max_length=200)
    body = models.TextField()
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.METIER
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.OPEN
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="support_tickets_created",
    )
    reply = models.TextField(blank=True)
    replied_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="support_tickets_replied",
    )
    replied_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.subject


class PushDevice(UUIDModel, TimeStampedModel):
    """Jeton Expo / FCM pour notifications push terrain."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_devices",
    )
    farm = models.ForeignKey(
        "farms.Farm",
        on_delete=models.CASCADE,
        related_name="push_devices",
        null=True,
        blank=True,
    )
    token = models.CharField(max_length=255, db_index=True)
    platform = models.CharField(max_length=32, blank=True, default="")
    device_name = models.CharField(max_length=120, blank=True, default="")
    is_active = models.BooleanField(default=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-updated_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "token"], name="uniq_push_device_user_token"
            )
        ]

    def __str__(self) -> str:
        return f"{self.user_id}:{self.token[:24]}"


class InAppNotification(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        HEALTH = "HEALTH", "Santé"
        TASK = "TASK", "Tâche"
        PURCHASE = "PURCHASE", "Achat"
        SYSTEM = "SYSTEM", "Système"
        SUPPORT = "SUPPORT", "Support"
        BACKUP = "BACKUP", "Backup"
        DELIVERY = "DELIVERY", "Livraison"
        SPENDING = "SPENDING", "Dépense"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.CASCADE, related_name="notifications"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="in_app_notifications",
        null=True,
        blank=True,
        help_text="Null = visible pour tous les membres de la ferme.",
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.SYSTEM)
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True)
    link = models.CharField(max_length=255, blank=True)
    dedupe_key = models.CharField(max_length=120, blank=True, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["farm", "user", "read_at"]),
        ]

    def __str__(self) -> str:
        return self.title
