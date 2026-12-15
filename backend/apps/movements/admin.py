from django.contrib import admin

from .models import AnimalMovement


@admin.register(AnimalMovement)
class AnimalMovementAdmin(admin.ModelAdmin):
    list_display = (
        "movement_type",
        "animal",
        "batch",
        "quantity",
        "moved_at",
        "farm",
    )
    list_filter = ("movement_type",)
