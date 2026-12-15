from rest_framework import serializers

from .models import BusinessPartner, PartnerContact


class BusinessPartnerSerializer(serializers.ModelSerializer):
    class Meta:
        model = BusinessPartner
        fields = (
            "id",
            "name",
            "partner_type",
            "phone",
            "email",
            "address",
            "city",
            "tax_id",
            "contact_person",
            "observations",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class PartnerContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = PartnerContact
        fields = ("id", "partner", "name", "phone", "email", "role", "created_at")
        read_only_fields = ("id", "created_at")
