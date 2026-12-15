from django.urls import path

from .views import (
    CashAccountDetailView,
    CashAccountListCreateView,
    ManualMovementView,
    TransactionListView,
    TransferView,
)

urlpatterns = [
    path("accounts/", CashAccountListCreateView.as_view(), name="cash-accounts"),
    path("accounts/<uuid:id>/", CashAccountDetailView.as_view(), name="cash-account-detail"),
    path("transactions/", TransactionListView.as_view(), name="treasury-txs"),
    path("transfer/", TransferView.as_view(), name="treasury-transfer"),
    path("movements/", ManualMovementView.as_view(), name="treasury-movements"),
]
