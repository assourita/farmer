from datetime import date

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import MilkCollection
from .serializers import MilkCollectionSerializer, MilkPriceSerializer
from .services import milk_kpi, record_milking, set_milk_price


def _parse_date(value: str | None) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


class MilkCollectionListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": ("milk.view", "milk.record"), "POST": ("milk.record",)}
    serializer_class = MilkCollectionSerializer
    queryset = MilkCollection.objects.select_related(
        "species", "animal", "batch", "created_by"
    )
    filterset_fields = ("animal", "batch", "species", "session", "collected_at")
    ordering_fields = ("collected_at", "created_at")

    def create(self, request, *args, **kwargs):
        farm = self.get_farm()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            row = record_milking(
                farm=farm, user=request.user, **serializer.validated_data
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(row).data, status=status.HTTP_201_CREATED)


class MilkKpiView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("milk.view", "milk.record", "reports.view")

    def get(self, request):
        return Response(
            milk_kpi(
                farm=get_request_farm(request),
                date_from=_parse_date(request.query_params.get("from")),
                date_to=_parse_date(request.query_params.get("to")),
            )
        )


class MilkPriceView(APIView):
    """Prix du litre, décidé par le gérant."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("milk.record",)

    def post(self, request):
        serializer = MilkPriceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        price = set_milk_price(
            farm=get_request_farm(request),
            user=request.user,
            price_xof=serializer.validated_data["price_xof"],
        )
        return Response({"price_xof": str(price)})
