from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    username = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = (
            "id",
            "user",
            "username",
            "farm",
            "action",
            "entity_type",
            "entity_id",
            "old_value",
            "new_value",
            "metadata",
            "created_at",
        )

    def get_username(self, obj):
        if not obj.user_id:
            return None
        return obj.user.username
