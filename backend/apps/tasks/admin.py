from django.contrib import admin

from .models import Task, TaskStatusHistory


class TaskStatusHistoryInline(admin.TabularInline):
    model = TaskStatusHistory
    extra = 0
    readonly_fields = ("from_status", "to_status", "changed_by", "note", "created_at")
    can_delete = False


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "status",
        "priority",
        "due_at",
        "assigned_employee",
        "farm",
    )
    list_filter = ("status", "priority")
    search_fields = ("title",)
    inlines = [TaskStatusHistoryInline]
