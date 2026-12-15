from rest_framework import serializers

from .models import FarmBackup, InAppNotification, PushDevice, SupportTicket


class FarmBackupSerializer(serializers.ModelSerializer):
    class Meta:
        model = FarmBackup
        fields = (
            "id",
            "label",
            "animals_count",
            "partners_count",
            "inventory_count",
            "created_by",
            "created_at",
            "restored_at",
            "restored_by",
            "restore_report",
        )
        read_only_fields = fields


class FarmBackupDetailSerializer(FarmBackupSerializer):
    class Meta(FarmBackupSerializer.Meta):
        fields = FarmBackupSerializer.Meta.fields + ("payload",)


class SupportTicketSerializer(serializers.ModelSerializer):
    created_by_label = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = (
            "id",
            "subject",
            "body",
            "category",
            "status",
            "created_by",
            "created_by_label",
            "reply",
            "replied_by",
            "replied_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "status",
            "created_by",
            "created_by_label",
            "reply",
            "replied_by",
            "replied_at",
            "created_at",
            "updated_at",
        )

    def get_created_by_label(self, obj):
        if not obj.created_by_id:
            return None
        u = obj.created_by
        return u.get_full_name() or u.username


class SupportTicketCreateSerializer(serializers.Serializer):
    subject = serializers.CharField(max_length=200)
    body = serializers.CharField()
    category = serializers.ChoiceField(
        choices=SupportTicket.Category.choices, required=False
    )


class SupportTicketReplySerializer(serializers.Serializer):
    reply = serializers.CharField()


class InAppNotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = InAppNotification
        fields = (
            "id",
            "kind",
            "title",
            "body",
            "link",
            "read_at",
            "created_at",
        )
        read_only_fields = fields


class PushDeviceSerializer(serializers.ModelSerializer):
    class Meta:
        model = PushDevice
        fields = (
            "id",
            "token",
            "platform",
            "device_name",
            "is_active",
            "last_seen_at",
            "created_at",
        )
        read_only_fields = ("id", "is_active", "last_seen_at", "created_at")


class PushDeviceRegisterSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=255)
    platform = serializers.CharField(max_length=32, required=False, allow_blank=True)
    device_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True
    )
