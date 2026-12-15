from django.contrib import admin

from .models import Animal, WeightRecord


class WeightInline(admin.TabularInline):
    model = WeightRecord
    extra = 0


@admin.register(Animal)
class AnimalAdmin(admin.ModelAdmin):
    list_display = (
        "internal_id",
        "tag_number",
        "species",
        "status",
        "farm",
        "is_archived",
    )
    list_filter = ("status", "species", "sex", "is_archived")
    search_fields = ("internal_id", "tag_number", "name")
    inlines = [WeightInline]
