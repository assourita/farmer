import uuid

from django.conf import settings
from django.db import models


class OutboundMessage(models.Model):
    """Trace de chaque SMS / WhatsApp envoyé (codes de connexion exclus du texte)."""

    class Channel(models.TextChoices):
        SMS = "SMS", "SMS"
        WHATSAPP = "WHATSAPP", "WhatsApp"

    class Status(models.TextChoices):
        SENT = "SENT", "Envoyé"
        FAILED = "FAILED", "Échec"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.CASCADE, null=True, blank=True,
        related_name="outbound_messages",
    )
    channel = models.CharField(max_length=16, choices=Channel.choices)
    to = models.CharField(max_length=32)
    kind = models.CharField(max_length=40, help_text="otp, invoice, reminder, vaccine…")
    reference = models.CharField(max_length=80, blank=True)
    body = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices)
    provider = models.CharField(max_length=40, blank=True)
    error = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["farm", "kind", "reference"])]

    def __str__(self) -> str:
        return f"{self.channel} {self.kind} → {self.to} ({self.status})"
