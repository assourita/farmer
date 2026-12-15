from django.urls import path

from .views import MovementDetailView, MovementListCreateView

urlpatterns = [
    path("", MovementListCreateView.as_view(), name="movements-list"),
    path("<uuid:id>/", MovementDetailView.as_view(), name="movements-detail"),
]
