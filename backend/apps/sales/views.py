from decimal import Decimal, InvalidOperation

from django.db.models import Exists, OuterRef
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.deliveries.serializers import DeliveryNoteSerializer
from apps.deliveries.services import deliver_remaining_from_order
from apps.invoicing.models import Invoice
from apps.invoicing.serializers import InvoiceSerializer
from apps.permissions.rbac import HasFarmPermission

from .models import SalesOrder, SalesQuote
from .serializers import SalesOrderSerializer, SalesQuoteSerializer
from .quick import QuickSaleSerializer, quick_sale, sales_catalog
from .services import create_customer_invoice_from_order


class QuickSaleView(APIView):
    """Vente en un écran : commande, livraison et facture client."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.manage",)

    def post(self, request):
        farm = get_request_farm(request)
        ser = QuickSaleSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            order, delivery, invoice = quick_sale(
                farm=farm, user=request.user, **ser.validated_data
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "order": SalesOrderSerializer(order).data,
                "delivery_number": delivery.number,
                "invoice": InvoiceSerializer(invoice).data,
            },
            status=status.HTTP_201_CREATED,
        )


class SalesCatalogView(APIView):
    """Produits avec stock vendable, et lots d'animaux disponibles."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.view", "sales.manage")

    def get(self, request):
        return Response(sales_catalog(farm=get_request_farm(request)))


class SalesQuoteListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("sales.view", "sales.manage"),
        "POST": ("sales.manage",),
    }
    serializer_class = SalesQuoteSerializer
    queryset = SalesQuote.objects.prefetch_related("items").select_related("customer")
    filterset_fields = ("status", "customer")
    search_fields = ("number", "customer__name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class SalesQuoteDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.view", "sales.manage")
    serializer_class = SalesQuoteSerializer
    queryset = SalesQuote.objects.prefetch_related("items")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class SalesOrderListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("sales.view", "sales.manage"),
        "POST": ("sales.manage",),
    }
    serializer_class = SalesOrderSerializer
    queryset = (
        SalesOrder.objects.prefetch_related("items")
        .select_related("customer")
        .annotate(
            is_invoiced=Exists(
                Invoice.objects.filter(
                    sales_order=OuterRef("pk"),
                    invoice_type=Invoice.InvoiceType.CUSTOMER,
                ).exclude(status=Invoice.Status.CANCELLED)
            )
        )
    )
    filterset_fields = ("status", "customer", "quote")
    search_fields = ("number", "customer__name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class SalesOrderDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.view", "sales.manage")
    serializer_class = SalesOrderSerializer
    queryset = SalesOrder.objects.prefetch_related("items")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class DeliverSalesOrderView(APIView):
    """Create (+ confirm) a delivery for remaining quantities on a sales order."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.manage",)

    def post(self, request, id):
        farm = get_request_farm(request)
        auto_confirm = request.data.get("auto_confirm", True)
        try:
            order = SalesOrder.objects.prefetch_related("items").get(id=id, farm=farm)
            delivery = deliver_remaining_from_order(
                order=order,
                user=request.user,
                auto_confirm=bool(auto_confirm),
            )
        except SalesOrder.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            DeliveryNoteSerializer(delivery).data, status=status.HTTP_201_CREATED
        )


class CreateInvoiceFromSalesOrderView(APIView):
    """Create a distinct customer invoice linked to the sales order."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.manage", "invoices.manage")

    def post(self, request, id):
        farm = get_request_farm(request)
        tax_raw = request.data.get("tax_xof", 0)
        try:
            tax = Decimal(str(tax_raw or 0))
        except (InvalidOperation, TypeError):
            return Response(
                {"detail": "tax_xof invalide."}, status=status.HTTP_400_BAD_REQUEST
            )
        try:
            order = SalesOrder.objects.prefetch_related("items").get(id=id, farm=farm)
            invoice = create_customer_invoice_from_order(
                order=order, user=request.user, tax_xof=tax
            )
        except SalesOrder.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED
        )
