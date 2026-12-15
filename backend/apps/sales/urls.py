from django.urls import path

from .views import (
    CreateInvoiceFromSalesOrderView,
    DeliverSalesOrderView,
    SalesOrderDetailView,
    SalesOrderListCreateView,
    SalesQuoteDetailView,
    SalesQuoteListCreateView,
)

urlpatterns = [
    path("quotes/", SalesQuoteListCreateView.as_view(), name="sales-quotes"),
    path("quotes/<uuid:id>/", SalesQuoteDetailView.as_view(), name="sales-quote-detail"),
    path("orders/", SalesOrderListCreateView.as_view(), name="sales-orders"),
    path("orders/<uuid:id>/", SalesOrderDetailView.as_view(), name="sales-order-detail"),
    path(
        "orders/<uuid:id>/deliver/",
        DeliverSalesOrderView.as_view(),
        name="sales-order-deliver",
    ),
    path(
        "orders/<uuid:id>/create-invoice/",
        CreateInvoiceFromSalesOrderView.as_view(),
        name="sales-order-invoice",
    ),
]
