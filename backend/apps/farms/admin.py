from django.contrib import admin

from .models import Farm, FarmMembership


class FarmMembershipInline(admin.TabularInline):
    model = FarmMembership
    extra = 0


@admin.register(Farm)
class FarmAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "slug",
        "city",
        "region",
        "status",
        "has_lifetime_license",
        "created_at",
    )
    list_filter = ("status", "has_lifetime_license", "region")
    search_fields = ("name", "slug", "city")
    prepopulated_fields = {"slug": ("name",)}
    inlines = [FarmMembershipInline]


@admin.register(FarmMembership)
class FarmMembershipAdmin(admin.ModelAdmin):
    list_display = ("user", "farm", "role", "is_active", "is_default")
    list_filter = ("is_active", "is_default", "role__code")
    search_fields = ("user__username", "farm__name")
