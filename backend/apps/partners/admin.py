from django.contrib import admin

from .models import BusinessPartner, PartnerContact


class ContactInline(admin.TabularInline):
    model = PartnerContact
    extra = 0


@admin.register(BusinessPartner)
class BusinessPartnerAdmin(admin.ModelAdmin):
    list_display = ("name", "partner_type", "city", "phone", "farm", "is_active")
    list_filter = ("partner_type", "is_active")
    search_fields = ("name", "phone")
    inlines = [ContactInline]
