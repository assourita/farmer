from django.http import HttpResponse
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import membership_role_codes, get_active_membership
from apps.permissions.models import Role

from .models import OwnerPeriodicReport
from .pdf import build_owner_report_pdf
from .serializers import OwnerPeriodicReportSerializer
from .services import owner_period_snapshot


def _is_farm_manager(user, farm) -> bool:
    m = get_active_membership(user=user, farm=farm)
    if not m:
        return False
    return Role.SystemCode.FARM_MANAGER in membership_role_codes(m)


class OwnerPeriodicReportListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "reports.owner_submit")
    serializer_class = OwnerPeriodicReportSerializer
    queryset = OwnerPeriodicReport.objects.select_related("created_by")
    filterset_fields = ("status",)
    search_fields = ("title",)

    def get_queryset(self):
        qs = super().get_queryset()
        farm = self.get_farm()
        # Propriétaire : seulement les rapports soumis ; gérant : tous.
        if not _is_farm_manager(self.request.user, farm):
            qs = qs.filter(status=OwnerPeriodicReport.Status.SUBMITTED)
        return qs

    def create(self, request, *args, **kwargs):
        farm = get_request_farm(request)
        if not _is_farm_manager(request.user, farm):
            return Response(
                {"detail": "Seul le gérant peut produire un rapport au propriétaire."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["period_end"] < data["period_start"]:
            return Response(
                {"detail": "La fin de période doit être après le début."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        snap = owner_period_snapshot(
            farm=farm,
            period_start=data["period_start"],
            period_end=data["period_end"],
        )
        report = OwnerPeriodicReport.objects.create(
            farm=farm,
            title=data["title"],
            period_start=data["period_start"],
            period_end=data["period_end"],
            difficulties=data.get("difficulties", ""),
            recommendations=data.get("recommendations", ""),
            snapshot=snap,
            created_by=request.user,
            status=OwnerPeriodicReport.Status.DRAFT,
        )
        return Response(
            OwnerPeriodicReportSerializer(report).data,
            status=status.HTTP_201_CREATED,
        )


class OwnerPeriodicReportDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "reports.owner_submit")
    serializer_class = OwnerPeriodicReportSerializer
    queryset = OwnerPeriodicReport.objects.select_related("created_by")
    lookup_field = "id"

    def get_queryset(self):
        qs = super().get_queryset()
        farm = self.get_farm()
        if not _is_farm_manager(self.request.user, farm):
            qs = qs.filter(status=OwnerPeriodicReport.Status.SUBMITTED)
        return qs

    def patch(self, request, *args, **kwargs):
        farm = get_request_farm(request)
        if not _is_farm_manager(request.user, farm):
            return Response(
                {"detail": "Seul le gérant peut modifier un rapport."},
                status=status.HTTP_403_FORBIDDEN,
            )
        report = self.get_object()
        if report.status == OwnerPeriodicReport.Status.SUBMITTED:
            return Response(
                {"detail": "Rapport déjà soumis — non modifiable."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        for field in ("title", "difficulties", "recommendations"):
            if field in request.data:
                setattr(report, field, request.data.get(field) or "")
        period_changed = False
        if "period_start" in request.data and request.data["period_start"]:
            from datetime import date

            report.period_start = date.fromisoformat(str(request.data["period_start"]))
            period_changed = True
        if "period_end" in request.data and request.data["period_end"]:
            from datetime import date

            report.period_end = date.fromisoformat(str(request.data["period_end"]))
            period_changed = True
        if period_changed:
            report.snapshot = owner_period_snapshot(
                farm=farm,
                period_start=report.period_start,
                period_end=report.period_end,
            )
        report.save()
        return Response(OwnerPeriodicReportSerializer(report).data)


class OwnerPeriodicReportSubmitView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("reports.owner_submit",)

    def post(self, request, id):
        farm = get_request_farm(request)
        if not _is_farm_manager(request.user, farm):
            return Response(
                {"detail": "Seul le gérant peut soumettre ce rapport."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            report = OwnerPeriodicReport.objects.get(id=id, farm=farm)
        except OwnerPeriodicReport.DoesNotExist:
            return Response({"detail": "Rapport introuvable."}, status=404)
        if report.status == OwnerPeriodicReport.Status.SUBMITTED:
            return Response(OwnerPeriodicReportSerializer(report).data)
        report.snapshot = owner_period_snapshot(
            farm=farm,
            period_start=report.period_start,
            period_end=report.period_end,
        )
        report.status = OwnerPeriodicReport.Status.SUBMITTED
        report.submitted_at = timezone.now()
        report.save(
            update_fields=[
                "snapshot",
                "status",
                "submitted_at",
                "updated_at",
            ]
        )
        return Response(OwnerPeriodicReportSerializer(report).data)


class OwnerPeriodicReportPdfView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "reports.owner_submit")

    def get(self, request, id):
        farm = get_request_farm(request)
        try:
            report = OwnerPeriodicReport.objects.select_related("farm").get(
                id=id, farm=farm
            )
        except OwnerPeriodicReport.DoesNotExist:
            return Response({"detail": "Rapport introuvable."}, status=404)
        if (
            report.status != OwnerPeriodicReport.Status.SUBMITTED
            and not _is_farm_manager(request.user, farm)
        ):
            return Response({"detail": "Rapport non disponible."}, status=403)
        pdf_bytes = build_owner_report_pdf(report=report)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = (
            f'attachment; filename="rapport-proprietaire-{report.period_end}.pdf"'
        )
        return response
