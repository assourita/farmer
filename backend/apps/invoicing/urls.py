from django.urls import path

from .views import InvoiceDetailView, InvoiceListCreateView

urlpatterns = [
    path("", InvoiceListCreateView.as_view(), name="invoices-list"),
    path("<uuid:id>/", InvoiceDetailView.as_view(), name="invoices-detail"),
]
