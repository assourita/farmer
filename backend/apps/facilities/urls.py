from django.urls import path

from .views import (
    BuildingDetailView,
    BuildingListCreateView,
    EnclosureDetailView,
    EnclosureListCreateView,
    ZoneDetailView,
    ZoneListCreateView,
)

urlpatterns = [
    path("zones/", ZoneListCreateView.as_view(), name="zones-list"),
    path("zones/<uuid:id>/", ZoneDetailView.as_view(), name="zones-detail"),
    path("buildings/", BuildingListCreateView.as_view(), name="buildings-list"),
    path("buildings/<uuid:id>/", BuildingDetailView.as_view(), name="buildings-detail"),
    path("enclosures/", EnclosureListCreateView.as_view(), name="enclosures-list"),
    path(
        "enclosures/<uuid:id>/",
        EnclosureDetailView.as_view(),
        name="enclosures-detail",
    ),
]
