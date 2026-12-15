from django.contrib import admin

from .models import SyncOperation


@admin.register(SyncOperation)
class SyncOperationAdmin(admin.ModelAdmin):
    list_display = (
        "client_operation_id",
        "operation_type",
        "status",
        "farm",
        "user",
        "created_at",
    )
    list_filter = ("status", "operation_type")
    search_fields = ("client_operation_id", "error_message")
    readonly_fields = (
        "id",
        "client_operation_id",
        "payload",
        "result",
        "created_at",
        "updated_at",
    )
