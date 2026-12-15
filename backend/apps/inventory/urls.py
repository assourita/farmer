from django.urls import path

from .views import (
    InventoryItemDetailView,
    InventoryItemListCreateView,
    LowStockListView,
    PhysicalInventoryView,
    StockMovementCreateView,
    StockMovementListView,
)

urlpatterns = [
    path("items/", InventoryItemListCreateView.as_view(), name="inventory-items"),
    path(
        "items/<uuid:id>/",
        InventoryItemDetailView.as_view(),
        name="inventory-item-detail",
    ),
    path("low-stock/", LowStockListView.as_view(), name="inventory-low-stock"),
    path("movements/", StockMovementListView.as_view(), name="stock-movements"),
    path(
        "movements/create/",
        StockMovementCreateView.as_view(),
        name="stock-movements-create",
    ),
    path(
        "physical-inventory/",
        PhysicalInventoryView.as_view(),
        name="inventory-physical",
    ),
]
