from django.urls import path

from .views import (
    BatchCloseView,
    BatchDetailView,
    BatchEventCreateView,
    BatchEventListView,
    BatchListCreateView,
)

urlpatterns = [
    path("", BatchListCreateView.as_view(), name="batches-list"),
    path("events/", BatchEventListView.as_view(), name="batch-events-list"),
    path("events/create/", BatchEventCreateView.as_view(), name="batch-events-create"),
    path("<uuid:id>/", BatchDetailView.as_view(), name="batches-detail"),
    path("<uuid:id>/close/", BatchCloseView.as_view(), name="batches-close"),
]
