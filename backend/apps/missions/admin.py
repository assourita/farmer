from django.contrib import admin

from .models import DeliveryMission


@admin.register(DeliveryMission)
class DeliveryMissionAdmin(admin.ModelAdmin):
    list_display = ("number", "farm", "courier", "customer", "status", "scheduled_for")
    list_filter = ("status", "scheduled_for")
    search_fields = ("number", "customer__name")
