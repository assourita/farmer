from django.contrib import admin

from .models import AnimalBatch, BatchEvent


class BatchEventInline(admin.TabularInline):
    model = BatchEvent
    extra = 0
    readonly_fields = ("created_at",)


@admin.register(AnimalBatch)
class AnimalBatchAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name",
        "species",
        "initial_count",
        "current_count",
        "status",
        "farm",
    )
    list_filter = ("status", "species")
    inlines = [BatchEventInline]
