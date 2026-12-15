from django.contrib import admin

from .models import Building, Enclosure, FacilityZone


@admin.register(FacilityZone)
class FacilityZoneAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "farm", "is_active")


@admin.register(Building)
class BuildingAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "building_type", "zone", "farm", "is_active")
    list_filter = ("building_type", "condition")


@admin.register(Enclosure)
class EnclosureAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name",
        "building",
        "capacity",
        "current_occupancy",
        "farm",
    )
    filter_horizontal = ("allowed_species",)
