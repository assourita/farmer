from django.contrib import admin

from .models import CashAccount, FinancialTransaction


@admin.register(CashAccount)
class CashAccountAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "account_type", "balance_xof", "farm", "is_active")
    readonly_fields = ("balance_xof",)


@admin.register(FinancialTransaction)
class FinancialTransactionAdmin(admin.ModelAdmin):
    list_display = ("account", "tx_type", "amount_xof", "balance_after_xof", "occurred_at", "farm")
    list_filter = ("tx_type",)
