from django.contrib import admin

from .models import HealthNotifyLog, HealthRecord, VaccinationProtocol


@admin.register(HealthRecord)
class HealthRecordAdmin(admin.ModelAdmin):
    list_display = (
        "record_type",
        "animal",
        "batch",
        "recorded_at",
        "next_action_at",
        "protocol",
        "farm",
    )
    list_filter = ("record_type", "validation_status")


@admin.register(VaccinationProtocol)
class VaccinationProtocolAdmin(admin.ModelAdmin):
    list_display = ("name", "species", "interval_days", "is_active", "farm")
    list_filter = ("is_active", "applies_to")


@admin.register(HealthNotifyLog)
class HealthNotifyLogAdmin(admin.ModelAdmin):
    list_display = ("channel", "target_phone", "status", "due_date", "created_at", "farm")
    list_filter = ("channel", "status")
