from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.common.images import image_from_request
from apps.permissions.rbac import HasFarmPermission

from .models import DailyReport
from .parser import main_activity, parse_report
from .serializers import DailyReportInput, DailyReportSerializer
from .services import check_report, mark_recorded, record_report


class DailyReportListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    """Journal de la ferme : le propriétaire lit, le gérant saisit."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("journal.view", "journal.record"),
        "POST": ("journal.record",),
    }
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    serializer_class = DailyReportSerializer
    queryset = DailyReport.objects.select_related(
        "entered_by", "checked_by", "employee"
    ).prefetch_related("changes__user")
    filterset_fields = {
        "status": ["exact"],
        "activity": ["exact"],
        "employee": ["exact"],
        "reported_at": ["date", "date__gte", "date__lte"],
    }
    search_fields = ("content", "reporter_name")

    def create(self, request, *args, **kwargs):
        ser = DailyReportInput(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            report = record_report(
                farm=self.get_farm(),
                user=request.user,
                photo=image_from_request(request),
                **ser.validated_data,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(report).data, status=status.HTTP_201_CREATED)


class ReportPreviewView(APIView):
    """Montre ce qui est reconnu dans un message collé, avant l'enregistrement."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("journal.record",)

    def post(self, request):
        rows = parse_report(str(request.data.get("content") or "")[:5000])
        return Response({"items": rows, "activity": main_activity(rows)})


class _ReportAction(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("journal.record",)

    def run(self, request, report):
        raise NotImplementedError

    def post(self, request, id):
        report = get_object_or_404(DailyReport, id=id, farm=get_request_farm(request))
        try:
            report = self.run(request, report)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(DailyReportSerializer(report, context={"request": request}).data)


class CheckReportView(_ReportAction):
    def run(self, request, report):
        return check_report(
            report=report,
            user=request.user,
            content=request.data.get("content"),
            note=request.data.get("note") or "",
        )


class MarkRecordedView(_ReportAction):
    def run(self, request, report):
        codes = request.data.get("codes")
        if not isinstance(codes, list):
            codes = [request.data.get("code")]
        return mark_recorded(report=report, user=request.user, codes=[str(c) for c in codes])
