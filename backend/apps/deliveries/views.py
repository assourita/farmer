from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import DeliveryNote
from .serializers import DeliveryNoteSerializer
from .services import confirm_delivery


class DeliveryListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("sales.view", "sales.manage"),
        "POST": ("sales.manage",),
    }
    serializer_class = DeliveryNoteSerializer
    queryset = DeliveryNote.objects.select_related(
        "sales_order__customer"
    ).prefetch_related("items")
    filterset_fields = ("status", "sales_order")
    search_fields = ("number", "sales_order__number", "sales_order__customer__name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class ConfirmDeliveryView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("sales.manage",)

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            delivery = DeliveryNote.objects.get(id=id, farm=farm)
            delivery = confirm_delivery(delivery=delivery, user=request.user)
        except DeliveryNote.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(DeliveryNoteSerializer(delivery).data)
