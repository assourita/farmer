from django.contrib import admin

from .models import FarmBackup, InAppNotification, PushDevice, SupportTicket


@admin.register(FarmBackup)
class FarmBackupAdmin(admin.ModelAdmin):
    list_display = (
        "label",
        "farm",
        "animals_count",
        "partners_count",
        "inventory_count",
        "created_at",
        "restored_at",
    )


@admin.register(SupportTicket)
class SupportTicketAdmin(admin.ModelAdmin):
    list_display = ("subject", "category", "status", "farm", "created_at")
    list_filter = ("status", "category")


@admin.register(InAppNotification)
class InAppNotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "kind", "farm", "user", "read_at", "created_at")
    list_filter = ("kind",)


@admin.register(PushDevice)
class PushDeviceAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "farm",
        "platform",
        "is_active",
        "last_seen_at",
        "updated_at",
    )
    list_filter = ("platform", "is_active")
