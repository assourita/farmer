from django.urls import path

from .views import MilkCollectionListCreateView, MilkKpiView

urlpatterns = [
    path("collections/", MilkCollectionListCreateView.as_view(), name="milk-collections"),
    path("kpi/", MilkKpiView.as_view(), name="milk-kpi"),
]
