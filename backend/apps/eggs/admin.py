from django.contrib import admin

from .models import EggCollection, FeedConsumption


@admin.register(EggCollection)
class EggCollectionAdmin(admin.ModelAdmin):
    list_display = (
        "collected_at",
        "farm",
        "batch",
        "unit_mode",
        "trays_count",
        "quantity",
        "broken",
        "created_by",
        "created_at",
    )
    list_filter = ("collected_at", "unit_mode", "farm")
    search_fields = ("batch__code", "batch__name", "notes")
    raw_id_fields = ("farm", "batch", "building", "stock_movement", "created_by")


@admin.register(FeedConsumption)
class FeedConsumptionAdmin(admin.ModelAdmin):
    list_display = (
        "consumed_at",
        "farm",
        "batch",
        "item",
        "quantity",
        "created_by",
        "created_at",
    )
    list_filter = ("consumed_at", "farm")
    raw_id_fields = ("farm", "batch", "item", "stock_movement", "created_by")
