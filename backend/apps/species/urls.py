from django.urls import path

from .views import BreedDetailView, BreedListCreateView, SeedSpeciesView, SpeciesListView

urlpatterns = [
    path("", SpeciesListView.as_view(), name="species-list"),
    path("seed/", SeedSpeciesView.as_view(), name="species-seed"),
    path("breeds/", BreedListCreateView.as_view(), name="breeds-list"),
    path("breeds/<uuid:id>/", BreedDetailView.as_view(), name="breeds-detail"),
]
