from rest_framework import serializers

from apps.employees.models import Employee

from .models import DailyReport, DailyReportChange
from .parser import parse_report


def _person(user) -> str:
    return (user.get_full_name() or user.username) if user else ""


class DailyReportChangeSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportChange
        fields = ("id", "status", "status_label", "user_name", "previous_content", "note", "created_at")

    def get_user_name(self, obj):
        return _person(obj.user)


class DailyReportSerializer(serializers.ModelSerializer):
    activity_label = serializers.CharField(source="get_activity_display", read_only=True)
    source_label = serializers.CharField(source="get_source_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    entered_by_name = serializers.SerializerMethodField()
    checked_by_name = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()
    changes = DailyReportChangeSerializer(many=True, read_only=True)

    class Meta:
        model = DailyReport
        fields = (
            "id",
            "reported_at",
            "activity",
            "activity_label",
            "source",
            "source_label",
            "reporter_name",
            "employee",
            "content",
            "photo",
            "status",
            "status_label",
            "items",
            "entered_by_name",
            "checked_by_name",
            "checked_at",
            "changes",
            "created_at",
        )

    def get_entered_by_name(self, obj):
        return _person(obj.entered_by)

    def get_checked_by_name(self, obj):
        return _person(obj.checked_by)

    def get_items(self, obj):
        done = set(obj.recorded or [])
        return [{**row, "recorded": row["code"] in done} for row in parse_report(obj.content)]


class DailyReportInput(serializers.Serializer):
    content = serializers.CharField(max_length=5000)
    reporter_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    employee = serializers.PrimaryKeyRelatedField(
        queryset=Employee.objects.all(), required=False, allow_null=True
    )
    reported_at = serializers.DateTimeField(required=False)
    activity = serializers.ChoiceField(
        choices=DailyReport.Activity.choices, required=False, allow_blank=True
    )
    source = serializers.ChoiceField(
        choices=DailyReport.Source.choices, required=False, allow_blank=True
    )
