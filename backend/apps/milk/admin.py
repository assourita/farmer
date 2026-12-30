from django.contrib import admin

from .models import MilkCollection


@admin.register(MilkCollection)
class MilkCollectionAdmin(admin.ModelAdmin):
    list_display = (
        "collected_at",
        "session",
        "farm",
        "species",
        "animal",
        "batch",
        "quantity_l",
        "home_use_l",
        "lost_l",
        "created_by",
    )
    list_filter = ("collected_at", "session", "farm")
    raw_id_fields = ("farm", "animal", "batch", "stock_movement", "created_by")
