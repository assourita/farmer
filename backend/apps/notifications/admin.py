from django.contrib import admin

from .models import OutboundMessage


@admin.register(OutboundMessage)
class OutboundMessageAdmin(admin.ModelAdmin):
    list_display = ("created_at", "kind", "channel", "to", "status", "provider")
    list_filter = ("kind", "channel", "status")
    search_fields = ("to", "reference")
