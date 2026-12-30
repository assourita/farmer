from django.contrib import admin

from .models import SpendingRequest


@admin.register(SpendingRequest)
class SpendingRequestAdmin(admin.ModelAdmin):
    list_display = ("created_at", "farm", "kind", "label", "amount_xof", "status")
    list_filter = ("status", "kind")
    search_fields = ("label", "notes")
