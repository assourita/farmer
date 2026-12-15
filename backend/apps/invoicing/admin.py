from django.contrib import admin

from .models import Invoice, InvoiceItem


class ItemInline(admin.TabularInline):
    model = InvoiceItem
    extra = 0


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = (
        "number",
        "invoice_type",
        "partner",
        "total_xof",
        "amount_paid_xof",
        "status",
        "farm",
    )
    list_filter = ("invoice_type", "status")
    inlines = [ItemInline]
