from django.contrib import admin

from .models import DeliveryNote, DeliveryNoteItem


class ItemInline(admin.TabularInline):
    model = DeliveryNoteItem
    extra = 0


@admin.register(DeliveryNote)
class DeliveryNoteAdmin(admin.ModelAdmin):
    list_display = ("number", "sales_order", "status", "delivered_at", "farm")
    inlines = [ItemInline]
