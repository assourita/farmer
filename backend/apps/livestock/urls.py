from django.urls import path

from .views import (
    AnimalArchiveView,
    AnimalDetailView,
    AnimalListCreateView,
    WeightRecordListCreateView,
)

urlpatterns = [
    path("", AnimalListCreateView.as_view(), name="animals-list"),
    path("weights/", WeightRecordListCreateView.as_view(), name="animals-weights"),
    path("<uuid:id>/", AnimalDetailView.as_view(), name="animals-detail"),
    path("<uuid:id>/archive/", AnimalArchiveView.as_view(), name="animals-archive"),
]
