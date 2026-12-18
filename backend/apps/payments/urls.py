from django.urls import path

from .views import (
    AuthorizeInvoicePaymentView,
    PartnerBalanceView,
    PayInvoiceView,
    PaymentCreateView,
    PaymentListView,
)

from .online_views import (
    OnlinePaymentDetailView,
    OnlinePaymentListCreateView,
    SandboxCheckoutView,
    provider_webhook,
)

urlpatterns = [
    path("online/", OnlinePaymentListCreateView.as_view(), name="online-payments"),
    path("online/<uuid:id>/", OnlinePaymentDetailView.as_view(), name="online-payment-detail"),
    path("online/sandbox/<str:token>/", SandboxCheckoutView.as_view(), name="online-payment-sandbox"),
    path("online/webhook/<str:provider>/", provider_webhook, name="online-payment-webhook"),
    path("", PaymentListView.as_view(), name="payments-list"),
    path("create/", PaymentCreateView.as_view(), name="payments-create"),
    path(
        "invoices/<uuid:id>/authorize/",
        AuthorizeInvoicePaymentView.as_view(),
        name="invoice-authorize-payment",
    ),
    path(
        "invoices/<uuid:id>/pay/",
        PayInvoiceView.as_view(),
        name="invoice-pay",
    ),
    path(
        "partners/<uuid:partner_id>/balance/",
        PartnerBalanceView.as_view(),
        name="partner-balance",
    ),
]
