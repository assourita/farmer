from django.contrib import admin

from .models import InventoryItem, StockMovement


class StockMovementInline(admin.TabularInline):
    model = StockMovement
    extra = 0
    readonly_fields = (
        "movement_type",
        "quantity",
        "quantity_delta",
        "quantity_after",
        "moved_at",
        "created_at",
    )
    can_delete = False


@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name",
        "category",
        "quantity_on_hand",
        "alert_threshold",
        "farm",
    )
    list_filter = ("category", "is_active")
    search_fields = ("code", "name")
    inlines = [StockMovementInline]
    readonly_fields = ("quantity_on_hand",)


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = (
        "item",
        "movement_type",
        "quantity_delta",
        "quantity_after",
        "moved_at",
        "farm",
    )
    list_filter = ("movement_type",)
