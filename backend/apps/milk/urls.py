from django.urls import path

from .views import MilkCollectionListCreateView, MilkKpiView, MilkPriceView

urlpatterns = [
    path("collections/", MilkCollectionListCreateView.as_view(), name="milk-collections"),
    path("kpi/", MilkKpiView.as_view(), name="milk-kpi"),
    path("price/", MilkPriceView.as_view(), name="milk-price"),
]
