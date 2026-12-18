from datetime import timedelta
from decimal import Decimal

from django.db.models import DecimalField, F, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import InventoryItem, StockMovement
from .serializers import (
    InventoryItemSerializer,
    PhysicalInventorySerializer,
    StockMovementSerializer,
)
from .services import apply_physical_inventory, apply_stock_movement

CONSUMPTION_DAYS = 30


def with_consumption(qs):
    """Ajoute out_30d : quantités sorties sur les 30 derniers jours."""
    since = timezone.now() - timedelta(days=CONSUMPTION_DAYS)
    out = (
        StockMovement.objects.filter(
            item=OuterRef("pk"),
            movement_type=StockMovement.MovementType.OUT,
            moved_at__gte=since,
        )
        .values("item")
        .annotate(total=Sum("quantity"))
        .values("total")
    )
    dec = DecimalField(max_digits=14, decimal_places=3)
    return qs.annotate(
        out_30d=Coalesce(Subquery(out, output_field=dec), Value(Decimal("0")), output_field=dec)
    )


class InventoryItemListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("inventory.view",),
        "POST": ("inventory.manage",),
    }
    serializer_class = InventoryItemSerializer
    queryset = InventoryItem.objects.all()
    filterset_fields = ("category", "is_active")

    def get_queryset(self):
        return with_consumption(super().get_queryset())
    search_fields = ("code", "name", "location")

    def perform_create(self, serializer):
        # Initial quantity must stay 0 — only movements change stock.
        item = serializer.save(farm=self.get_farm(), quantity_on_hand=0)
        log_action(
            user=self.request.user,
            farm=item.farm,
            action="CREATE",
            entity_type="InventoryItem",
            entity_id=str(item.id),
            new_value={"code": item.code},
        )


class InventoryItemDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("inventory.view",),
        "PUT": ("inventory.manage",),
        "PATCH": ("inventory.manage",),
    }
    serializer_class = InventoryItemSerializer
    queryset = InventoryItem.objects.all()
    lookup_field = "id"


class LowStockListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("inventory.view",)
    serializer_class = InventoryItemSerializer
    filterset_fields = ("category",)
    search_fields = ("code", "name", "location")

    def get_queryset(self):
        farm = self.get_farm()
        return with_consumption(
            InventoryItem.objects.filter(
                farm=farm,
                is_active=True,
                quantity_on_hand__lte=F("alert_threshold"),
            )
        )


class StockMovementListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("inventory.view",)
    serializer_class = StockMovementSerializer
    queryset = StockMovement.objects.select_related("item")
    filterset_fields = ("item", "movement_type")


class StockMovementCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = (
        "inventory.receive",
        "inventory.issue",
        "inventory.manage",
    )

    def post(self, request):
        farm = get_request_farm(request)
        serializer = StockMovementSerializer(
            data=request.data, context={"farm": farm, "request": request}
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            movement = apply_stock_movement(
                farm=farm,
                item=data["item"],
                movement_type=data["movement_type"],
                quantity=data["quantity"],
                moved_at=data.get("moved_at"),
                unit_cost_xof=data.get("unit_cost_xof"),
                reference=data.get("reference", ""),
                location_from=data.get("location_from", ""),
                location_to=data.get("location_to", ""),
                reason=data.get("reason", ""),
                notes=data.get("notes", ""),
                user=request.user,
            )
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        log_action(
            user=request.user,
            farm=farm,
            action="STOCK_MOVEMENT",
            entity_type="StockMovement",
            entity_id=str(movement.id),
            new_value={
                "type": movement.movement_type,
                "delta": str(movement.quantity_delta),
                "after": str(movement.quantity_after),
            },
        )
        return Response(
            StockMovementSerializer(movement).data, status=status.HTTP_201_CREATED
        )


class PhysicalInventoryView(APIView):
    """Inventaire physique guidé : stock = quantité comptée."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("inventory.manage", "inventory.receive", "inventory.issue")

    def post(self, request):
        farm = get_request_farm(request)
        serializer = PhysicalInventorySerializer(
            data=request.data, context={"farm": farm}
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            movement = apply_physical_inventory(
                farm=farm,
                item=data["item"],
                counted_quantity=data["counted_quantity"],
                notes=data.get("notes", ""),
                reference=data.get("reference", ""),
                user=request.user,
            )
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        log_action(
            user=request.user,
            farm=farm,
            action="STOCK_INVENTORY",
            entity_type="StockMovement",
            entity_id=str(movement.id),
            new_value={
                "counted": str(movement.quantity),
                "delta": str(movement.quantity_delta),
                "after": str(movement.quantity_after),
            },
        )
        return Response(
            StockMovementSerializer(movement).data, status=status.HTTP_201_CREATED
        )
