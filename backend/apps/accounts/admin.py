from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import User


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    list_display = (
        "username",
        "email",
        "first_name",
        "last_name",
        "is_platform_admin",
        "is_staff",
        "is_active",
    )
    list_filter = ("is_platform_admin", "is_staff", "is_active")
    fieldsets = DjangoUserAdmin.fieldsets + (
        ("FARM MANAGER", {"fields": ("phone", "is_platform_admin")}),
    )
    add_fieldsets = DjangoUserAdmin.add_fieldsets + (
        (None, {"fields": ("phone", "is_platform_admin")}),
    )
