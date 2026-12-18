from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.livestock.models import Animal

from .models import HealthNotifyLog, HealthRecord, VaccinationProtocol


class HealthRecordSerializer(serializers.ModelSerializer):
    animal_label = serializers.SerializerMethodField()
    batch_label = serializers.SerializerMethodField()
    protocol_name = serializers.CharField(
        source="protocol.name", read_only=True, allow_null=True
    )
    photos = serializers.SerializerMethodField()

    def get_photos(self, obj):
        request = self.context.get("request")
        out = []
        for p in obj.photos.all():
            url = p.image.url
            out.append(request.build_absolute_uri(url) if request else url)
        return out

    class Meta:
        model = HealthRecord
        fields = (
            "id",
            "record_type",
            "validation_status",
            "animal",
            "animal_label",
            "batch",
            "batch_label",
            "recorded_at",
            "diagnosis",
            "symptoms",
            "medication",
            "dosage",
            "duration_days",
            "cost_xof",
            "next_action_at",
            "protocol",
            "protocol_name",
            "observations",
            "responsible",
            "reported_by",
            "validated_by",
            "validated_at",
            "validation_note",
            "photos",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "animal_label",
            "batch_label",
            "protocol_name",
            "validation_status",
            "reported_by",
            "validated_by",
            "validated_at",
            "validation_note",
            "created_at",
            "updated_at",
        )

    def get_animal_label(self, obj):
        if not obj.animal_id:
            return None
        a = obj.animal
        return a.tag_number or a.internal_id or str(a.id)

    def get_batch_label(self, obj):
        if not obj.batch_id:
            return None
        return f"{obj.batch.code} — {obj.batch.name}"

    def validate(self, attrs):
        farm = self.context["farm"]
        animal = attrs.get("animal")
        batch = attrs.get("batch")
        protocol = attrs.get("protocol")
        if self.instance is None and not animal and not batch:
            raise serializers.ValidationError(
                "Indiquez un animal ou un lot concerné."
            )
        assert_same_farm(animal, batch, protocol, farm=farm)
        return attrs


class VaccinationProtocolSerializer(serializers.ModelSerializer):
    species_name = serializers.CharField(source="species.name", read_only=True)

    class Meta:
        model = VaccinationProtocol
        fields = (
            "id",
            "species",
            "species_name",
            "name",
            "interval_days",
            "first_due_days",
            "applies_to",
            "is_active",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "species_name", "created_at", "updated_at")


class HealthNotifyLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = HealthNotifyLog
        fields = (
            "id",
            "channel",
            "status",
            "target_phone",
            "message",
            "whatsapp_url",
            "related_record",
            "due_date",
            "label",
            "created_by",
            "created_at",
        )
        read_only_fields = fields


class NotifyPrepareSerializer(serializers.Serializer):
    channel = serializers.ChoiceField(choices=HealthNotifyLog.Channel.choices)
    phone = serializers.CharField(max_length=32)
    record_id = serializers.UUIDField(required=False, allow_null=True)
    due_date = serializers.DateField(required=False, allow_null=True)
    label = serializers.CharField(required=False, allow_blank=True, default="")
    animal_label = serializers.CharField(required=False, allow_blank=True, default="")
    batch_label = serializers.CharField(required=False, allow_blank=True, default="")
