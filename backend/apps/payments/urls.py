from django.urls import path

from .views import (
    AuthorizeInvoicePaymentView,
    PartnerBalanceView,
    PayInvoiceView,
    PaymentCreateView,
    PaymentListView,
)

urlpatterns = [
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
