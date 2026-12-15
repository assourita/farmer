from rest_framework import serializers

from .models import OwnerPeriodicReport


class OwnerPeriodicReportSerializer(serializers.ModelSerializer):
    author_label = serializers.SerializerMethodField()

    class Meta:
        model = OwnerPeriodicReport
        fields = (
            "id",
            "title",
            "period_start",
            "period_end",
            "status",
            "snapshot",
            "difficulties",
            "recommendations",
            "created_by",
            "author_label",
            "submitted_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "snapshot",
            "status",
            "created_by",
            "author_label",
            "submitted_at",
            "created_at",
            "updated_at",
        )

    def get_author_label(self, obj):
        if not obj.created_by_id:
            return None
        u = obj.created_by
        name = f"{u.first_name} {u.last_name}".strip()
        return name or u.username
