from django.urls import path

from .views import (
    ApproveSpendingView,
    CancelSpendingView,
    RejectSpendingView,
    SpendingListView,
)

urlpatterns = [
    path("", SpendingListView.as_view(), name="spending-list"),
    path("<uuid:id>/approve/", ApproveSpendingView.as_view(), name="spending-approve"),
    path("<uuid:id>/reject/", RejectSpendingView.as_view(), name="spending-reject"),
    path("<uuid:id>/cancel/", CancelSpendingView.as_view(), name="spending-cancel"),
]
