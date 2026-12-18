from django.urls import path

from .views import (
    HealthCalendarView,
    HealthNotifyListView,
    HealthNotifyPrepareView,
    HealthPhotoView,
    HealthRecordDetailView,
    HealthRecordListCreateView,
    HealthRecordRejectView,
    HealthRecordValidateView,
    HealthReminderListView,
    VaccinationProtocolDetailView,
    VaccinationProtocolListCreateView,
)

urlpatterns = [
    path("", HealthRecordListCreateView.as_view(), name="health-list"),
    path("reminders/", HealthReminderListView.as_view(), name="health-reminders"),
    path("calendar/", HealthCalendarView.as_view(), name="health-calendar"),
    path("protocols/", VaccinationProtocolListCreateView.as_view(), name="health-protocols"),
    path(
        "protocols/<uuid:id>/",
        VaccinationProtocolDetailView.as_view(),
        name="health-protocol-detail",
    ),
    path("notify/", HealthNotifyListView.as_view(), name="health-notify-list"),
    path(
        "notify/prepare/",
        HealthNotifyPrepareView.as_view(),
        name="health-notify-prepare",
    ),
    path("<uuid:id>/", HealthRecordDetailView.as_view(), name="health-detail"),
    path("<uuid:id>/photos/", HealthPhotoView.as_view(), name="health-photos"),
    path(
        "<uuid:id>/validate/",
        HealthRecordValidateView.as_view(),
        name="health-validate",
    ),
    path(
        "<uuid:id>/reject/",
        HealthRecordRejectView.as_view(),
        name="health-reject",
    ),
]
