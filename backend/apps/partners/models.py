from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class BusinessPartner(UUIDModel, TimeStampedModel):
    class PartnerType(models.TextChoices):
        CLIENT = "CLIENT", "Client"
        SUPPLIER = "SUPPLIER", "Fournisseur"
        CLIENT_SUPPLIER = "CLIENT_SUPPLIER", "Client et fournisseur"
        SERVICE_PROVIDER = "SERVICE_PROVIDER", "Prestataire"
        TRANSPORTER = "TRANSPORTER", "Transporteur"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="partners"
    )
    name = models.CharField(max_length=200)
    partner_type = models.CharField(
        max_length=30, choices=PartnerType.choices, default=PartnerType.CLIENT
    )
    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    address = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=120, blank=True)
    tax_id = models.CharField(max_length=80, blank=True)
    contact_person = models.CharField(max_length=150, blank=True)
    observations = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        indexes = [models.Index(fields=["farm", "partner_type"])]

    def __str__(self) -> str:
        return self.name


class PartnerContact(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="partner_contacts"
    )
    partner = models.ForeignKey(
        BusinessPartner, on_delete=models.CASCADE, related_name="contacts"
    )
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    role = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["name"]
