from rest_framework import serializers

from .models import TraceCertificate


class TraceCertificateSerializer(serializers.ModelSerializer):
    animal_label = serializers.SerializerMethodField()
    batch_label = serializers.SerializerMethodField()
    customer_name = serializers.CharField(
        source="customer.name", read_only=True, allow_null=True
    )
    sales_order_number = serializers.CharField(
        source="sales_order.number", read_only=True, allow_null=True
    )
    subject_label = serializers.SerializerMethodField()

    class Meta:
        model = TraceCertificate
        fields = (
            "id",
            "number",
            "animal",
            "animal_label",
            "batch",
            "batch_label",
            "subject_label",
            "customer",
            "customer_name",
            "sales_order",
            "sales_order_number",
            "issued_at",
            "notes",
            "snapshot",
            "issued_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_animal_label(self, obj):
        if not obj.animal_id:
            return None
        a = obj.animal
        return a.tag_number or a.internal_id

    def get_batch_label(self, obj):
        if not obj.batch_id:
            return None
        return f"{obj.batch.code} — {obj.batch.name}"

    def get_subject_label(self, obj):
        snap = obj.snapshot or {}
        return snap.get("label") or self.get_animal_label(obj) or self.get_batch_label(obj)


class IssueCertificateSerializer(serializers.Serializer):
    animal_id = serializers.UUIDField(required=False, allow_null=True)
    batch_id = serializers.UUIDField(required=False, allow_null=True)
    customer_id = serializers.UUIDField(required=False, allow_null=True)
    sales_order_id = serializers.UUIDField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    issued_at = serializers.DateField(required=False, allow_null=True)

    def validate(self, attrs):
        if not attrs.get("animal_id") and not attrs.get("batch_id"):
            raise serializers.ValidationError(
                "Indiquez animal_id ou batch_id."
            )
        if attrs.get("animal_id") and attrs.get("batch_id"):
            raise serializers.ValidationError(
                "Un seul sujet : animal ou lot."
            )
        return attrs
