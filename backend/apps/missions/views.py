import json
from datetime import date

from rest_framework import generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.common.images import image_from_request
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import user_has_any_permission
from apps.treasury.models import CashAccount

from . import services
from .models import DeliveryMission
from .serializers import MissionCreateSerializer, MissionSerializer, person

READ = ("missions.view", "missions.manage", "missions.self")
FOLLOW = ("missions.view", "missions.manage")


def visible_missions(request, farm):
    """Toutes celles de la ferme pour le suivi ; les siennes pour un coursier."""
    qs = (
        DeliveryMission.objects.filter(farm=farm)
        .select_related(
            "courier", "customer", "sales_order", "invoice", "assigned_by", "closed_by"
        )
        .prefetch_related("lines__product", "events__user")
    )
    if not user_has_any_permission(user=request.user, farm=farm, codes=FOLLOW):
        qs = qs.filter(courier=request.user)
    return qs


class _VisibleMissions:
    def get_queryset(self):
        return visible_missions(self.request, get_request_farm(self.request))


class MissionListCreateView(_VisibleMissions, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": READ, "POST": ("missions.manage",)}
    serializer_class = MissionSerializer
    filterset_fields = {
        "status": ["exact", "in"],
        "courier": ["exact"],
        "customer": ["exact"],
        "scheduled_for": ["exact", "gte", "lte"],
    }
    search_fields = ("number", "customer__name")

    def create(self, request, *args, **kwargs):
        farm = get_request_farm(request)
        ser = MissionCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        courier = services.farm_couriers(farm).filter(pk=data.pop("courier")).first()
        if courier is None:
            return Response(
                {"detail": "Choisissez un coursier actif de la ferme."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            mission = services.create_mission(
                farm=farm, user=request.user, courier=courier, **data
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            self.get_serializer(self.get_queryset().get(pk=mission.pk)).data,
            status=status.HTTP_201_CREATED,
        )


class MissionDetailView(_VisibleMissions, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = READ
    serializer_class = MissionSerializer
    lookup_field = "id"


class CourierListView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = FOLLOW

    def get(self, request):
        return Response(
            [
                {"id": str(u.id), "name": person(u), "phone": u.phone}
                for u in services.farm_couriers(get_request_farm(request))
            ]
        )


class MissionSummaryView(APIView):
    """Livré, rapporté et perdu par coursier sur une période."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = FOLLOW

    def get(self, request):
        qs = (
            DeliveryMission.objects.filter(farm=get_request_farm(request))
            .exclude(status=DeliveryMission.Status.CANCELLED)
            .select_related("courier")
            .prefetch_related("lines")
        )
        for param, lookup in (("from", "gte"), ("to", "lte")):
            try:
                day = date.fromisoformat(request.query_params.get(param) or "")
            except ValueError:
                continue
            qs = qs.filter(**{f"scheduled_for__{lookup}": day})
        return Response(services.mission_summary(qs))


class _MissionAction(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def run(self, request, farm, id):
        raise NotImplementedError

    @staticmethod
    def lines(request):
        lines = request.data.get("lines")
        if isinstance(lines, str):  # formulaire avec photo
            try:
                lines = json.loads(lines)
            except ValueError as exc:
                raise ValueError("Quantités illisibles.") from exc
        if lines is not None and not isinstance(lines, list):
            raise ValueError("Quantités illisibles.")
        return lines

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            mission = self.run(request, farm, id)
        except DeliveryMission.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        fresh = visible_missions(request, farm).get(pk=mission.pk)
        return Response(MissionSerializer(fresh, context={"request": request}).data)


class PickUpView(_MissionAction):
    required_permissions = ("missions.self",)

    def run(self, request, farm, id):
        return services.pick_up(
            mission_id=id,
            farm=farm,
            courier=request.user,
            lines=self.lines(request),
            note=request.data.get("note") or "",
        )


class DeliverView(_MissionAction):
    required_permissions = ("missions.self",)

    def run(self, request, farm, id):
        return services.deliver(
            mission_id=id,
            farm=farm,
            courier=request.user,
            lines=self.lines(request),
            receiver_name=request.data.get("receiver_name") or "",
            cash_collected_xof=request.data.get("cash_collected_xof") or 0,
            note=request.data.get("note") or "",
            photo=image_from_request(request),
        )


class IncidentView(_MissionAction):
    required_permissions = ("missions.self",)

    def run(self, request, farm, id):
        return services.report_incident(
            mission_id=id,
            farm=farm,
            courier=request.user,
            note=request.data.get("note"),
            photo=image_from_request(request),
        )


class CloseView(_MissionAction):
    required_permissions = ("missions.manage",)

    def run(self, request, farm, id):
        account = None
        if request.data.get("cash_account"):
            account = CashAccount.objects.filter(
                farm=farm, id=request.data["cash_account"], is_active=True
            ).first()
        return services.close_mission(
            mission_id=id,
            farm=farm,
            user=request.user,
            lines=self.lines(request),
            note=request.data.get("note") or "",
            cash_account=account,
            cash_received_xof=request.data.get("cash_received_xof"),
            method=request.data.get("method") or "CASH",
        )


class CancelView(_MissionAction):
    required_permissions = ("missions.manage",)

    def run(self, request, farm, id):
        return services.cancel_mission(
            mission_id=id, farm=farm, user=request.user, note=request.data.get("note") or ""
        )
