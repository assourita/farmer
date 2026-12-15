from django.contrib import admin

from .models import SalesOrder, SalesOrderItem, SalesQuote, SalesQuoteItem


class QuoteItemInline(admin.TabularInline):
    model = SalesQuoteItem
    extra = 0


@admin.register(SalesQuote)
class SalesQuoteAdmin(admin.ModelAdmin):
    list_display = ("number", "customer", "status", "total_xof", "farm")
    inlines = [QuoteItemInline]


class OrderItemInline(admin.TabularInline):
    model = SalesOrderItem
    extra = 0


@admin.register(SalesOrder)
class SalesOrderAdmin(admin.ModelAdmin):
    list_display = ("number", "customer", "status", "total_xof", "farm")
    inlines = [OrderItemInline]
