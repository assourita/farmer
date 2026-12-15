from django.contrib import admin

from .models import Payment, PaymentAllocation


class AllocationInline(admin.TabularInline):
    model = PaymentAllocation
    extra = 0


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = (
        "reference",
        "direction",
        "method",
        "amount_xof",
        "status",
        "partner",
        "farm",
    )
    list_filter = ("direction", "method", "status")
    inlines = [AllocationInline]
