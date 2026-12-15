from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = (
        "created_at",
        "action",
        "entity_type",
        "entity_id",
        "user",
        "farm",
    )
    list_filter = ("action", "entity_type")
    search_fields = ("entity_id", "user__username", "farm__name")
    readonly_fields = (
        "id",
        "user",
        "farm",
        "action",
        "entity_type",
        "entity_id",
        "old_value",
        "new_value",
        "metadata",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
