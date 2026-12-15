from django.contrib import admin

from .models import Permission, Role


@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "category")
    search_fields = ("code", "name")


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "farm", "is_system", "can_approve_financial")
    list_filter = ("is_system", "can_approve_financial")
    filter_horizontal = ("permissions",)
