from django.urls import path

from .views import (
    MessagingStatusView,
    OutboundMessageListView,
    ReceivableRemindersView,
    SendInvoiceView,
    VaccineAlertsView,
)

urlpatterns = [
    path("status/", MessagingStatusView.as_view(), name="messaging-status"),
    path("", OutboundMessageListView.as_view(), name="messaging-list"),
    path("invoices/<uuid:id>/send/", SendInvoiceView.as_view(), name="messaging-invoice-send"),
    path("reminders/", ReceivableRemindersView.as_view(), name="messaging-reminders"),
    path("vaccines/", VaccineAlertsView.as_view(), name="messaging-vaccines"),
]
