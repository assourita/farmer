from django.contrib import admin

from .models import DailyReport


@admin.register(DailyReport)
class DailyReportAdmin(admin.ModelAdmin):
    list_display = ("reported_at", "farm", "reporter_name", "activity", "status")
    list_filter = ("status", "activity")
    search_fields = ("content", "reporter_name")
