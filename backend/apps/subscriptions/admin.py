from django.contrib import admin

from .models import License, Subscription, SubscriptionPayment, SubscriptionPlan


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = (
        "code",
        "name",
        "billing_period",
        "price_xof",
        "grace_period_days",
        "is_active",
        "sort_order",
    )
    list_filter = ("billing_period", "is_active")
    search_fields = ("code", "name")
    prepopulated_fields = {"code": ("name",)}


@admin.register(License)
class LicenseAdmin(admin.ModelAdmin):
    list_display = (
        "farm",
        "license_type",
        "status",
        "starts_at",
        "ends_at",
        "created_at",
    )
    list_filter = ("license_type", "status")
    search_fields = ("farm__name", "farm__slug")
    readonly_fields = ("created_at", "updated_at")


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = (
        "farm",
        "plan",
        "status",
        "starts_at",
        "ends_at",
        "grace_ends_at",
        "auto_renew",
    )
    list_filter = ("status", "plan")
    search_fields = ("farm__name", "plan__code")


@admin.register(SubscriptionPayment)
class SubscriptionPaymentAdmin(admin.ModelAdmin):
    list_display = (
        "farm",
        "amount_xof",
        "method",
        "status",
        "paid_at",
        "reference",
        "recorded_by",
    )
    list_filter = ("status", "method")
    search_fields = ("farm__name", "reference")
