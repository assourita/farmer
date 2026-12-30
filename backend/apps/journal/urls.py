from django.urls import path

from .views import (
    CheckReportView,
    DailyReportListCreateView,
    MarkRecordedView,
    ReportPreviewView,
)

urlpatterns = [
    path("", DailyReportListCreateView.as_view(), name="journal-list"),
    path("preview/", ReportPreviewView.as_view(), name="journal-preview"),
    path("<uuid:id>/check/", CheckReportView.as_view(), name="journal-check"),
    path("<uuid:id>/recorded/", MarkRecordedView.as_view(), name="journal-recorded"),
]
