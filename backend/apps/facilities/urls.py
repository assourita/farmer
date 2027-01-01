from django.urls import path

from .map import FarmMapView
from .views import (
    BuildingDetailView,
    BuildingListCreateView,
    EnclosureDetailView,
    EnclosureListCreateView,
    PoultryTypeDetailView,
    PoultryTypeListCreateView,
    ZoneDetailView,
    ZoneListCreateView,
)

urlpatterns = [
    path("map/", FarmMapView.as_view(), name="farm-map"),
    path("zones/", ZoneListCreateView.as_view(), name="zones-list"),
    path("zones/<uuid:id>/", ZoneDetailView.as_view(), name="zones-detail"),
    path(
        "poultry-types/", PoultryTypeListCreateView.as_view(), name="poultry-types-list"
    ),
    path(
        "poultry-types/<uuid:id>/",
        PoultryTypeDetailView.as_view(),
        name="poultry-types-detail",
    ),
    path("buildings/", BuildingListCreateView.as_view(), name="buildings-list"),
    path("buildings/<uuid:id>/", BuildingDetailView.as_view(), name="buildings-detail"),
    path("enclosures/", EnclosureListCreateView.as_view(), name="enclosures-list"),
    path(
        "enclosures/<uuid:id>/",
        EnclosureDetailView.as_view(),
        name="enclosures-detail",
    ),
]
