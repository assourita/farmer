from django.urls import path

from .views import (
    ApprovePurchaseRequestView,
    CreateInvoiceFromOrderView,
    CreateOrderFromRequestView,
    GoodsReceiptListCreateView,
    PurchaseOrderDetailView,
    PurchaseOrderListView,
    PurchaseRequestDetailView,
    PurchaseRequestListCreateView,
    ReceivePurchaseOrderView,
    RejectPurchaseRequestView,
    SubmitPurchaseRequestView,
    ValidateGoodsReceiptView,
)

urlpatterns = [
    path("requests/", PurchaseRequestListCreateView.as_view(), name="pr-list"),
    path("requests/<uuid:id>/", PurchaseRequestDetailView.as_view(), name="pr-detail"),
    path("requests/<uuid:id>/submit/", SubmitPurchaseRequestView.as_view(), name="pr-submit"),
    path("requests/<uuid:id>/approve/", ApprovePurchaseRequestView.as_view(), name="pr-approve"),
    path("requests/<uuid:id>/reject/", RejectPurchaseRequestView.as_view(), name="pr-reject"),
    path("requests/<uuid:id>/create-order/", CreateOrderFromRequestView.as_view(), name="pr-order"),
    path("orders/", PurchaseOrderListView.as_view(), name="po-list"),
    path("orders/<uuid:id>/", PurchaseOrderDetailView.as_view(), name="po-detail"),
    path(
        "orders/<uuid:id>/receive/",
        ReceivePurchaseOrderView.as_view(),
        name="po-receive",
    ),
    path(
        "orders/<uuid:id>/create-invoice/",
        CreateInvoiceFromOrderView.as_view(),
        name="po-invoice",
    ),
    path("receipts/", GoodsReceiptListCreateView.as_view(), name="gr-list"),
    path("receipts/<uuid:id>/validate/", ValidateGoodsReceiptView.as_view(), name="gr-validate"),
]
