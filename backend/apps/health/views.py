from datetime import date, timedelta

from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .calendar_services import compute_vaccination_calendar, prepare_health_notify
from .models import HealthNotifyLog, HealthRecord, VaccinationProtocol
from .serializers import (
    HealthNotifyLogSerializer,
    HealthRecordSerializer,
    NotifyPrepareSerializer,
    VaccinationProtocolSerializer,
)
from .services import create_health_record, reject_health_record, validate_health_record


class HealthRecordListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("health.view", "health.manage", "health.report"),
        "POST": ("health.manage", "health.report"),
    }
    serializer_class = HealthRecordSerializer
    queryset = HealthRecord.objects.select_related("animal", "batch", "protocol")
    filterset_fields = ("record_type", "animal", "batch", "validation_status", "protocol")
    ordering_fields = ("recorded_at", "next_action_at", "created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = create_health_record(
            farm=self.get_farm(),
            user=request.user,
            data=serializer.validated_data,
        )
        out = HealthRecordSerializer(record, context=self.get_serializer_context())
        return Response(out.data, status=status.HTTP_201_CREATED)


class HealthRecordDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("health.view", "health.manage", "health.report"),
        "PUT": ("health.manage", "health.validate"),
        "PATCH": ("health.manage", "health.validate"),
    }
    serializer_class = HealthRecordSerializer
    queryset = HealthRecord.objects.select_related("animal", "batch", "protocol")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class HealthRecordValidateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.validate", "health.manage")

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            record = HealthRecord.objects.select_related("protocol").get(
                id=id, farm=farm
            )
            record = validate_health_record(
                record=record,
                user=request.user,
                note=request.data.get("note", ""),
            )
        except HealthRecord.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(HealthRecordSerializer(record, context={"farm": farm}).data)


class HealthRecordRejectView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.validate", "health.manage")

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            record = HealthRecord.objects.get(id=id, farm=farm)
            record = reject_health_record(
                record=record,
                user=request.user,
                note=request.data.get("note", ""),
            )
        except HealthRecord.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(HealthRecordSerializer(record, context={"farm": farm}).data)


class HealthReminderListView(FarmQuerysetMixin, generics.ListAPIView):
    """Upcoming / overdue health follow-ups."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.view", "health.manage", "health.report")
    serializer_class = HealthRecordSerializer

    def get_queryset(self):
        farm = self.get_farm()
        today = timezone.localdate()
        horizon_days = int(self.request.query_params.get("days", 30))
        horizon = today + timedelta(days=horizon_days)
        return (
            HealthRecord.objects.filter(farm=farm, next_action_at__isnull=False)
            .exclude(validation_status=HealthRecord.ValidationStatus.REJECTED)
            .filter(next_action_at__lte=horizon)
            .select_related("animal", "batch", "protocol")
            .order_by("next_action_at")
        )


class VaccinationProtocolListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("health.view", "health.manage", "health.report"),
        "POST": ("health.manage",),
    }
    serializer_class = VaccinationProtocolSerializer
    queryset = VaccinationProtocol.objects.select_related("species")
    filterset_fields = ("species", "is_active", "applies_to")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_create(self, serializer):
        protocol = serializer.save(farm=self.get_farm())
        log_action(
            user=self.request.user,
            farm=protocol.farm,
            action="CREATE",
            entity_type="VaccinationProtocol",
            entity_id=str(protocol.id),
            new_value={"name": protocol.name},
        )


class VaccinationProtocolDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("health.view", "health.manage", "health.report"),
        "PUT": ("health.manage",),
        "PATCH": ("health.manage",),
    }
    serializer_class = VaccinationProtocolSerializer
    queryset = VaccinationProtocol.objects.select_related("species")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class HealthCalendarView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.view", "health.manage", "health.report")

    def get(self, request):
        farm = get_request_farm(request)
        today = timezone.localdate()
        date_from_raw = request.query_params.get("from")
        date_to_raw = request.query_params.get("to")
        try:
            date_from = (
                date.fromisoformat(date_from_raw) if date_from_raw else today.replace(day=1)
            )
            date_to = (
                date.fromisoformat(date_to_raw)
                if date_to_raw
                else today + timedelta(days=30)
            )
        except ValueError:
            return Response(
                {"detail": "Dates invalides (AAAA-MM-JJ)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if date_to < date_from:
            return Response(
                {"detail": "La date de fin doit être après le début."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        items = compute_vaccination_calendar(
            farm=farm, date_from=date_from, date_to=date_to
        )
        return Response(
            {
                "period_start": date_from.isoformat(),
                "period_end": date_to.isoformat(),
                "results": items,
                "count": len(items),
            }
        )


class HealthNotifyListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.view", "health.manage")
    serializer_class = HealthNotifyLogSerializer
    queryset = HealthNotifyLog.objects.all()


class HealthNotifyPrepareView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("health.manage",)

    def post(self, request):
        farm = get_request_farm(request)
        ser = NotifyPrepareSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        record = None
        if data.get("record_id"):
            record = HealthRecord.objects.filter(
                id=data["record_id"], farm=farm
            ).select_related("animal", "batch", "protocol").first()
            if record is None:
                return Response(
                    {"detail": "Acte sanitaire introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        try:
            log = prepare_health_notify(
                farm=farm,
                user=request.user,
                channel=data["channel"],
                phone=data["phone"],
                label=data.get("label") or "",
                due_date=data.get("due_date"),
                related_record=record,
                animal_label=data.get("animal_label") or "",
                batch_label=data.get("batch_label") or "",
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            HealthNotifyLogSerializer(log).data, status=status.HTTP_201_CREATED
        )


class HealthPhotoView(APIView):
    """Photos d'un acte : liste (GET) et ajout (POST multipart « image » ou JSON « photo_base64 »)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("health.view", "health.manage", "health.report"),
        "POST": ("health.manage", "health.report"),
    }

    def _record(self, request, id):
        return HealthRecord.objects.filter(farm=get_request_farm(request), id=id).first()

    def get(self, request, id):
        record = self._record(request, id)
        if record is None:
            return Response({"detail": "Acte introuvable."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            [{"id": str(p.id), "url": request.build_absolute_uri(p.image.url)} for p in record.photos.all()]
        )

    def post(self, request, id):
        from .photos import PhotoError, save_base64_photo, save_photo

        record = self._record(request, id)
        if record is None:
            return Response({"detail": "Acte introuvable."}, status=status.HTTP_404_NOT_FOUND)
        try:
            upload = request.FILES.get("image")
            if upload is not None:
                photo = save_photo(record=record, data=upload.read(), user=request.user)
            elif request.data.get("photo_base64"):
                photo = save_base64_photo(record=record, encoded=request.data["photo_base64"], user=request.user)
            else:
                return Response({"detail": "Joignez une photo."}, status=status.HTTP_400_BAD_REQUEST)
        except PhotoError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {"id": str(photo.id), "url": request.build_absolute_uri(photo.image.url)},
            status=status.HTTP_201_CREATED,
        )
