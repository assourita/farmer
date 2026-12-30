from decimal import Decimal, InvalidOperation

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.invoicing.serializers import InvoiceSerializer
from apps.permissions.rbac import HasFarmPermission

from .models import GoodsReceipt, PurchaseOrder, PurchaseRequest
from .serializers import (
    GoodsReceiptSerializer,
    PurchaseOrderSerializer,
    PurchaseRequestSerializer,
)
from .services import (
    approve_purchase_request,
    create_order_from_request,
    create_supplier_invoice_from_order,
    receive_remaining_from_order,
    reject_purchase_request,
    submit_purchase_request,
    validate_goods_receipt,
)


class PurchaseRequestListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("purchases.view", "purchases.request", "purchases.approve"),
        "POST": ("purchases.request",),
    }
    serializer_class = PurchaseRequestSerializer
    queryset = PurchaseRequest.objects.prefetch_related("items").select_related(
        "supplier", "requested_by"
    )
    filterset_fields = ("status", "category", "supplier")
    search_fields = ("number", "notes", "supplier__name", "items__description")

    def get_queryset(self):
        requests = super().get_queryset()
        if self.request.query_params.get("mine") == "1":
            requests = requests.filter(requested_by=self.request.user)
        return requests

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class PurchaseRequestDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("purchases.view", "purchases.request", "purchases.approve")
    serializer_class = PurchaseRequestSerializer
    queryset = PurchaseRequest.objects.prefetch_related("items")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class PurchaseRequestActionView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]

    def _get_request(self, request, id):
        farm = get_request_farm(request)
        return PurchaseRequest.objects.get(id=id, farm=farm), farm


class SubmitPurchaseRequestView(PurchaseRequestActionView):
    required_permissions = ("purchases.request",)

    def post(self, request, id):
        try:
            pr, _ = self._get_request(request, id)
            pr = submit_purchase_request(request=pr, user=request.user)
        except PurchaseRequest.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseRequestSerializer(pr).data)


class ApprovePurchaseRequestView(PurchaseRequestActionView):
    required_permissions = ("purchases.approve",)

    def post(self, request, id):
        try:
            pr, _ = self._get_request(request, id)
            pr = approve_purchase_request(request=pr, user=request.user)
        except PurchaseRequest.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseRequestSerializer(pr).data)


class RejectPurchaseRequestView(PurchaseRequestActionView):
    required_permissions = ("purchases.approve",)

    def post(self, request, id):
        try:
            pr, _ = self._get_request(request, id)
            pr = reject_purchase_request(
                request=pr, user=request.user, reason=request.data.get("reason", "")
            )
        except PurchaseRequest.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseRequestSerializer(pr).data)


class CreateOrderFromRequestView(PurchaseRequestActionView):
    # La demande est déjà approuvée par le propriétaire : le gérant commande.
    required_any_permissions = ("purchases.request", "purchases.approve")

    def post(self, request, id):
        try:
            pr, _ = self._get_request(request, id)
            order = create_order_from_request(request=pr, user=request.user)
        except PurchaseRequest.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            PurchaseOrderSerializer(order).data, status=status.HTTP_201_CREATED
        )


class PurchaseOrderListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("purchases.view", "purchases.receive")
    serializer_class = PurchaseOrderSerializer
    queryset = PurchaseOrder.objects.prefetch_related("items").select_related("supplier")
    filterset_fields = ("status", "supplier", "purchase_request")
    search_fields = ("number", "supplier__name")


class PurchaseOrderDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("purchases.view", "purchases.receive")
    serializer_class = PurchaseOrderSerializer
    queryset = PurchaseOrder.objects.prefetch_related("items")
    lookup_field = "id"


class ReceivePurchaseOrderView(APIView):
    """Receive remaining quantities on a purchase order (creates + validates BR)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("purchases.receive", "inventory.receive")

    def post(self, request, id):
        farm = get_request_farm(request)
        auto_validate = request.data.get("auto_validate", True)
        try:
            order = PurchaseOrder.objects.prefetch_related("items").get(
                id=id, farm=farm
            )
            receipt = receive_remaining_from_order(
                order=order,
                user=request.user,
                auto_validate=bool(auto_validate),
            )
        except PurchaseOrder.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            GoodsReceiptSerializer(receipt).data, status=status.HTTP_201_CREATED
        )


class CreateInvoiceFromOrderView(APIView):
    """Create a distinct supplier invoice linked to the purchase order."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.manage", "purchases.approve")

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
            order = PurchaseOrder.objects.prefetch_related("items").get(
                id=id, farm=farm
            )
            invoice = create_supplier_invoice_from_order(
                order=order, user=request.user, tax_xof=tax
            )
        except PurchaseOrder.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED
        )


class GoodsReceiptListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("purchases.view", "purchases.receive", "inventory.receive"),
        "POST": ("purchases.receive", "inventory.receive"),
    }
    serializer_class = GoodsReceiptSerializer
    queryset = GoodsReceipt.objects.prefetch_related("items")
    filterset_fields = ("status", "purchase_order")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class ValidateGoodsReceiptView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("purchases.receive", "inventory.receive")

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            receipt = GoodsReceipt.objects.get(id=id, farm=farm)
            receipt = validate_goods_receipt(receipt=receipt, user=request.user)
        except GoodsReceipt.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(GoodsReceiptSerializer(receipt).data)
