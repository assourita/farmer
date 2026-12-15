from django.urls import path

from .views import ConfirmDeliveryView, DeliveryListCreateView

urlpatterns = [
    path("", DeliveryListCreateView.as_view(), name="deliveries-list"),
    path("<uuid:id>/confirm/", ConfirmDeliveryView.as_view(), name="deliveries-confirm"),
]
