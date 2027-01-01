from django.urls import path

from .views import (
    EggCollectionDetailView,
    EggCollectionListCreateView,
    EggKpiView,
    EggTodaySummaryView,
    FlocksView,
    FeedConsumptionListCreateView,
)

urlpatterns = [
    path("collections/", EggCollectionListCreateView.as_view(), name="eggs-collections"),
    path(
        "collections/<uuid:id>/",
        EggCollectionDetailView.as_view(),
        name="eggs-collection-detail",
    ),
    path("summary/today/", EggTodaySummaryView.as_view(), name="eggs-summary-today"),
    path("flocks/", FlocksView.as_view(), name="eggs-flocks"),
    path("kpi/", EggKpiView.as_view(), name="eggs-kpi"),
    path(
        "feed-consumptions/",
        FeedConsumptionListCreateView.as_view(),
        name="eggs-feed-consumptions",
    ),
]
