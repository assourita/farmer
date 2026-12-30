from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel

ZERO = Decimal("0")


class DeliveryMission(UUIDModel, TimeStampedModel):
    """Livraison confiée à un coursier de la ferme, de l'enlèvement à la clôture."""

    class Status(models.TextChoices):
        ASSIGNED = "ASSIGNED", "À enlever"
        PICKED_UP = "PICKED_UP", "En route"
        DELIVERED = "DELIVERED", "Livrée, à vérifier"
        CLOSED = "CLOSED", "Clôturée"
        CANCELLED = "CANCELLED", "Annulée"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="delivery_missions"
    )
    number = models.CharField(max_length=40)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ASSIGNED
    )
    courier = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="delivery_missions",
    )
    customer = models.ForeignKey(
        "partners.BusinessPartner",
        on_delete=models.PROTECT,
        related_name="delivery_missions",
    )
    sales_order = models.ForeignKey(
        "sales.SalesOrder",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="delivery_missions",
    )
    delivery_note = models.ForeignKey(
        "deliveries.DeliveryNote",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="missions",
    )
    invoice = models.ForeignKey(
        "invoicing.Invoice",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="missions",
    )
    scheduled_for = models.DateField()
    address = models.CharField(max_length=255, blank=True)
    contact_phone = models.CharField(max_length=32, blank=True)
    instructions = models.TextField(blank=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="missions_assigned",
    )
    picked_up_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    receiver_name = models.CharField(max_length=150, blank=True)
    cash_collected_xof = models.DecimalField(
        max_digits=14,
        decimal_places=0,
        default=ZERO,
        help_text="Argent remis par le client au coursier, vérifié à la clôture.",
    )
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="missions_closed",
    )

    class Meta:
        ordering = ["-scheduled_for", "-created_at"]
        indexes = [
            models.Index(fields=["farm", "status"]),
            models.Index(fields=["courier", "status"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "number"], name="uniq_delivery_mission_number"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.number} ({self.status})"


class MissionLine(UUIDModel, TimeStampedModel):
    """Produit confié : enlevé = livré + rapporté + perdu, une fois la livraison faite."""

    mission = models.ForeignKey(
        DeliveryMission, on_delete=models.CASCADE, related_name="lines"
    )
    product = models.ForeignKey(
        "catalog.Product", on_delete=models.PROTECT, related_name="mission_lines"
    )
    order_item = models.ForeignKey(
        "sales.SalesOrderItem",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="mission_lines",
    )
    label = models.CharField(max_length=255)
    unit = models.CharField(max_length=30)
    unit_price_xof = models.DecimalField(max_digits=14, decimal_places=0, default=ZERO)
    quantity_planned = models.DecimalField(max_digits=14, decimal_places=3)
    quantity_picked_up = models.DecimalField(max_digits=14, decimal_places=3, default=ZERO)
    quantity_delivered = models.DecimalField(max_digits=14, decimal_places=3, default=ZERO)
    quantity_returned = models.DecimalField(max_digits=14, decimal_places=3, default=ZERO)
    quantity_lost = models.DecimalField(max_digits=14, decimal_places=3, default=ZERO)
    loss_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["created_at"]


class MissionEvent(UUIDModel, TimeStampedModel):
    """Historique : qui a fait quoi, quand, avec la photo éventuelle."""

    class Kind(models.TextChoices):
        ASSIGNED = "ASSIGNED", "Livraison confiée"
        PICKED_UP = "PICKED_UP", "Produits enlevés"
        INCIDENT = "INCIDENT", "Incident signalé"
        DELIVERED = "DELIVERED", "Livraison confirmée"
        CLOSED = "CLOSED", "Vérifiée et clôturée"
        CANCELLED = "CANCELLED", "Livraison annulée"

    mission = models.ForeignKey(
        DeliveryMission, on_delete=models.CASCADE, related_name="events"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    happened_at = models.DateTimeField()
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="mission_events",
    )
    note = models.TextField(blank=True)
    photo = models.ImageField(upload_to="missions/%Y/%m/", blank=True)

    class Meta:
        ordering = ["happened_at", "created_at"]
