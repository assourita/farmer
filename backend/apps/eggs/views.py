from datetime import date, datetime

from django.db.models import Sum
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import EggCollection, FeedConsumption
from .serializers import EggCollectionSerializer, FeedConsumptionSerializer
from .services import (
    confirm_egg_collection,
    flocks_overview,
    poultry_kpi,
    record_feed_consumption,
)


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


class EggCollectionListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("eggs.view", "eggs.record"),
        "POST": ("eggs.record",),
    }
    serializer_class = EggCollectionSerializer
    queryset = EggCollection.objects.select_related(
        "batch", "batch__species", "building", "created_by"
    )
    filterset_fields = ("batch", "collected_at")
    ordering_fields = ("collected_at", "created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def create(self, request, *args, **kwargs):
        farm = self.get_farm()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            collection = confirm_egg_collection(
                farm=farm,
                user=request.user,
                collected_at=data["collected_at"],
                batch=data["batch"],
                quantity=data.get("quantity"),
                broken=data.get("broken") or 0,
                notes=data.get("notes") or "",
                building=data.get("building"),
                unit_mode=data.get("unit_mode") or EggCollection.UnitMode.EGG,
                trays_count=data.get("trays_count"),
                grades=data.get("grades") or {},
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        out = EggCollectionSerializer(collection, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)


class EggCollectionDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("eggs.view", "eggs.record"),
    }
    serializer_class = EggCollectionSerializer
    queryset = EggCollection.objects.select_related(
        "batch", "batch__species", "building", "created_by"
    )
    lookup_field = "id"


class EggTodaySummaryView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("eggs.view", "eggs.record")

    def get(self, request):
        farm = get_request_farm(request)
        today = date.today()
        kpi = poultry_kpi(farm=farm, date_from=today, date_to=today)
        return Response(
            {
                "date": today.isoformat(),
                "collections_count": kpi["collections_count"],
                "eggs_gross": kpi["eggs_gross"],
                "eggs_broken": kpi["eggs_broken"],
                "eggs_net": kpi["eggs_net"],
                "lay_rate_percent_avg": kpi["lay_rate_percent_avg"],
                "deaths_count": kpi["deaths_count"],
                "feed_consumed": kpi["feed_consumed"],
                "feed_cost_xof": kpi["feed_cost_xof"],
                "cost_per_egg_xof": kpi["cost_per_egg_xof"],
                "stock_on_hand": kpi["stock_on_hand"],
                "product_id": kpi["product_id"],
                "inventory_item_id": kpi["inventory_item_id"],
                "eggs_per_tray": kpi["eggs_per_tray"],
            }
        )


class EggKpiView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("eggs.view", "eggs.record", "reports.view")

    def get(self, request):
        farm = get_request_farm(request)
        date_from = _parse_date(request.query_params.get("from"))
        date_to = _parse_date(request.query_params.get("to"))
        batch_id = request.query_params.get("batch") or None
        return Response(
            poultry_kpi(
                farm=farm,
                date_from=date_from,
                date_to=date_to,
                batch_id=batch_id,
            )
        )


class FlocksView(APIView):
    """Poules et œufs : bâtiments, lots, effectifs, ponte et morts."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("eggs.view", "eggs.record", "batches.view")

    def get(self, request):
        days = 30 if request.query_params.get("days") == "30" else 7
        return Response(flocks_overview(farm=get_request_farm(request), days=days))


class FeedConsumptionListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("eggs.view", "eggs.record", "inventory.view", "inventory.issue"),
        "POST": ("eggs.record", "inventory.issue", "batches.manage"),
    }
    serializer_class = FeedConsumptionSerializer
    queryset = FeedConsumption.objects.select_related(
        "batch", "item", "created_by"
    )
    filterset_fields = ("batch", "consumed_at", "item")
    ordering_fields = ("consumed_at", "created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def create(self, request, *args, **kwargs):
        farm = self.get_farm()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            row = record_feed_consumption(
                farm=farm,
                user=request.user,
                batch=data["batch"],
                item=data["item"],
                quantity=data["quantity"],
                consumed_at=data["consumed_at"],
                notes=data.get("notes") or "",
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        out = FeedConsumptionSerializer(row, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)
