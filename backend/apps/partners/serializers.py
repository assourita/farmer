from rest_framework import serializers

from .models import BusinessPartner, PartnerContact


class BusinessPartnerSerializer(serializers.ModelSerializer):
    # Présents dans la liste seulement, si l'utilisateur a accès à la finance.
    receivable_xof = serializers.SerializerMethodField()
    payable_xof = serializers.SerializerMethodField()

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
            "receivable_xof",
            "payable_xof",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def get_receivable_xof(self, obj):
        return self._amount(obj, "receivable_xof")

    def get_payable_xof(self, obj):
        return self._amount(obj, "payable_xof")

    @staticmethod
    def _amount(obj, field):
        value = getattr(obj, field, None)
        return None if value is None else str(value)


class PartnerContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = PartnerContact
        fields = ("id", "partner", "name", "phone", "email", "role", "created_at")
        read_only_fields = ("id", "created_at")
