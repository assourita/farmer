from django.urls import path

from .views import (
    TaskDetailView,
    TaskHistoryListView,
    TaskListCreateView,
    TaskStatusUpdateView,
)

urlpatterns = [
    path("", TaskListCreateView.as_view(), name="tasks-list"),
    path("history/", TaskHistoryListView.as_view(), name="tasks-history"),
    path("<uuid:id>/", TaskDetailView.as_view(), name="tasks-detail"),
    path("<uuid:id>/status/", TaskStatusUpdateView.as_view(), name="tasks-status"),
]
