from django.utils import timezone
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from apps.common.api import FarmQuerysetMixin
from apps.permissions.rbac import HasFarmPermission

from .models import Invoice
from .serializers import InvoiceSerializer


class InvoiceListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("invoices.view", "invoices.manage"),
        "POST": ("invoices.manage",),
    }
    serializer_class = InvoiceSerializer
    queryset = Invoice.objects.prefetch_related("items").select_related("partner")
    filterset_fields = ("invoice_type", "status", "partner")
    search_fields = ("number", "partner__name")

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("overdue") in ("1", "true"):
            qs = qs.filter(
                due_at__lt=timezone.localdate(),
                status__in=(Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID),
            )
        if self.request.query_params.get("open") in ("1", "true"):
            qs = qs.filter(
                status__in=(Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID)
            )
        return qs

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class InvoiceDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.view", "invoices.manage")
    serializer_class = InvoiceSerializer
    queryset = Invoice.objects.prefetch_related("items")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx
