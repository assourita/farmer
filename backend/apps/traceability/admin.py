from django.contrib import admin

from .models import TraceCertificate


@admin.register(TraceCertificate)
class TraceCertificateAdmin(admin.ModelAdmin):
    list_display = ("number", "animal", "batch", "issued_at", "customer", "farm")
    search_fields = ("number",)
    list_filter = ("issued_at",)
