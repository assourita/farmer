from django.contrib import admin

from .models import AttendanceRecord, Employee, PayrollDisbursement


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = (
        "last_name",
        "first_name",
        "job_title",
        "status",
        "farm",
        "user",
    )
    list_filter = ("status",)
    search_fields = ("first_name", "last_name", "phone")


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = ("date", "employee", "status", "farm")
    list_filter = ("status", "date")


@admin.register(PayrollDisbursement)
class PayrollDisbursementAdmin(admin.ModelAdmin):
    list_display = (
        "kind",
        "employee",
        "net_xof",
        "status",
        "paid_at",
        "farm",
    )
    list_filter = ("kind", "status")
