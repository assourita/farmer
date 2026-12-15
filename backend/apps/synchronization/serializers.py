from rest_framework import serializers

from .models import SyncOperation


class SyncPushItemSerializer(serializers.Serializer):
    client_operation_id = serializers.UUIDField()
    operation_type = serializers.CharField(max_length=80)
    payload = serializers.JSONField(required=False, default=dict)
    client_created_at = serializers.DateTimeField(required=False, allow_null=True)


class SyncPushSerializer(serializers.Serializer):
    operations = SyncPushItemSerializer(many=True)


class SyncOperationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SyncOperation
        fields = (
            "id",
            "client_operation_id",
            "operation_type",
            "status",
            "result",
            "error_message",
            "client_created_at",
            "created_at",
        )
        read_only_fields = fields
