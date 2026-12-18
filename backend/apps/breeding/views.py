from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.batches.models import AnimalBatch
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .economics import batch_cost, farm_costs
from .models import BatchEconomics, PlannedAction, TabaskiRam, TabaskiReservation
from .planning import generate_plan
from .serializers import (
    BatchEconomicsSerializer,
    PlannedActionSerializer,
    TabaskiRamSerializer,
    TabaskiReservationSerializer,
)

PLAN_READ = ("batches.view", "batches.manage", "health.view", "health.manage")
PLAN_WRITE = ("batches.manage", "health.manage")
COST_READ = ("finance.view", "reports.view")
TABASKI_READ = ("animals.view", "sales.view")
TABASKI_WRITE = ("animals.update", "sales.manage")


class FarmContextMixin:
    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = get_request_farm(self.request)
        return ctx


class PlannedActionListCreateView(FarmContextMixin, FarmQuerysetMixin, generics.ListCreateAPIView):
    """Plan d'élevage : actions à venir, en retard et faites."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": PLAN_READ, "POST": PLAN_WRITE}
    serializer_class = PlannedActionSerializer
    queryset = PlannedAction.objects.select_related("batch", "done_by")
    filterset_fields = ("batch", "status", "kind")

    def get_queryset(self):
        qs = super().get_queryset()
        p = self.request.query_params
        if p.get("upcoming"):
            horizon = date.today() + timedelta(days=int(p.get("days") or 14))
            qs = qs.filter(status=PlannedAction.Status.PENDING, due_date__lte=horizon)
        if p.get("overdue"):
            qs = qs.filter(status=PlannedAction.Status.PENDING, due_date__lt=date.today())
        return qs

    def perform_create(self, serializer):
        serializer.save(farm=get_request_farm(self.request), source=PlannedAction.Source.MANUAL)


class PlannedActionDetailView(FarmContextMixin, FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": PLAN_READ, "PATCH": PLAN_WRITE, "PUT": PLAN_WRITE}
    serializer_class = PlannedActionSerializer
    queryset = PlannedAction.objects.select_related("batch", "done_by")
    lookup_field = "id"

    def perform_update(self, serializer):
        new_status = serializer.validated_data.get("status")
        if new_status == PlannedAction.Status.DONE and serializer.instance.status != new_status:
            serializer.save(done_at=timezone.now(), done_by=self.request.user)
        elif new_status == PlannedAction.Status.PENDING:
            serializer.save(done_at=None, done_by=None)
        else:
            serializer.save()


class PlanSummaryView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = PLAN_READ

    def get(self, request):
        farm = get_request_farm(request)
        today = date.today()
        pending = PlannedAction.objects.filter(farm=farm, status=PlannedAction.Status.PENDING)
        return Response(
            {
                "overdue": pending.filter(due_date__lt=today).count(),
                "today": pending.filter(due_date=today).count(),
                "week": pending.filter(due_date__range=(today, today + timedelta(days=7))).count(),
            }
        )


class RegeneratePlanView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = PLAN_WRITE

    def post(self, request, batch_id):
        farm = get_request_farm(request)
        batch = get_object_or_404(AnimalBatch, id=batch_id, farm=farm)
        created = generate_plan(batch, replace=True)
        return Response({"created": len(created)}, status=status.HTTP_201_CREATED)


class CostListView(APIView):
    """Prix de revient de chaque lot actif et prix de vente minimum conseillé."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = COST_READ

    def get(self, request):
        return Response({"results": farm_costs(get_request_farm(request))})


class BatchEconomicsView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": COST_READ, "PATCH": ("finance.approve", "batches.manage")}

    def get(self, request, batch_id):
        batch = get_object_or_404(AnimalBatch, id=batch_id, farm=get_request_farm(request))
        return Response(batch_cost(batch))

    def patch(self, request, batch_id):
        batch = get_object_or_404(AnimalBatch, id=batch_id, farm=get_request_farm(request))
        econ, _ = BatchEconomics.objects.get_or_create(batch=batch)
        ser = BatchEconomicsSerializer(econ, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(batch_cost(batch))


class TabaskiRamListCreateView(FarmContextMixin, FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": TABASKI_READ, "POST": TABASKI_WRITE}
    serializer_class = TabaskiRamSerializer
    queryset = TabaskiRam.objects.select_related("animal", "animal__species").prefetch_related(
        "reservations"
    )


class TabaskiRamDetailView(FarmContextMixin, FarmQuerysetMixin, generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": TABASKI_READ, "PATCH": TABASKI_WRITE, "PUT": TABASKI_WRITE, "DELETE": TABASKI_WRITE,
    }
    serializer_class = TabaskiRamSerializer
    queryset = TabaskiRam.objects.select_related("animal").prefetch_related("reservations")
    lookup_field = "id"


class TabaskiReservationListCreateView(
    FarmContextMixin, FarmQuerysetMixin, generics.ListCreateAPIView
):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": TABASKI_READ, "POST": TABASKI_WRITE}
    serializer_class = TabaskiReservationSerializer
    queryset = TabaskiReservation.objects.select_related("ram", "ram__animal")
    filterset_fields = ("status", "ram")

    def perform_create(self, serializer):
        serializer.save(farm=get_request_farm(self.request), created_by=self.request.user)


class TabaskiReservationDetailView(
    FarmContextMixin, FarmQuerysetMixin, generics.RetrieveUpdateAPIView
):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": TABASKI_READ, "PATCH": TABASKI_WRITE, "PUT": TABASKI_WRITE}
    serializer_class = TabaskiReservationSerializer
    queryset = TabaskiReservation.objects.select_related("ram", "ram__animal")
    lookup_field = "id"


class TabaskiSummaryView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = TABASKI_READ

    def get(self, request):
        farm = get_request_farm(request)
        rams = TabaskiRam.objects.filter(farm=farm)
        active = TabaskiReservation.objects.filter(farm=farm, status__in=TabaskiReservation.ACTIVE)
        agg = active.aggregate(
            price=Coalesce(Sum("agreed_price_xof"), Decimal("0")),
            deposits=Coalesce(Sum("deposit_xof"), Decimal("0")),
        )
        reached = sum(
            1
            for r in rams.select_related("animal")
            if r.target_weight_kg and r.animal.current_weight_kg
            and r.animal.current_weight_kg >= r.target_weight_kg
        )
        return Response(
            {
                "rams": rams.count(),
                "reserved": active.values("ram").distinct().count(),
                "at_target_weight": reached,
                "agreed_total_xof": int(agg["price"]),
                "deposits_xof": int(agg["deposits"]),
                "balance_xof": int(agg["price"]) - int(agg["deposits"]),
                "delivered": active.filter(status=TabaskiReservation.Status.DELIVERED).count(),
            }
        )
