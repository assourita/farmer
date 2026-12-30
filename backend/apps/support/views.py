from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import user_has_permission

from .models import FarmBackup, InAppNotification, SupportTicket
from .push import notify_farm_devices, register_push_device
from .serializers import (
    FarmBackupDetailSerializer,
    FarmBackupSerializer,
    InAppNotificationSerializer,
    PushDeviceRegisterSerializer,
    PushDeviceSerializer,
    SupportTicketCreateSerializer,
    SupportTicketReplySerializer,
    SupportTicketSerializer,
)
from .services import (
    create_farm_backup,
    create_support_ticket,
    reply_support_ticket,
    restore_farm_backup,
    sync_farm_notifications,
)


class BackupListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("farm.settings", "audit.view", "users.manage"),
        "POST": ("farm.settings", "users.manage"),
    }

    def get(self, request):
        farm = get_request_farm(request)
        qs = FarmBackup.objects.filter(farm=farm)[:50]
        return Response({"results": FarmBackupSerializer(qs, many=True).data})

    def post(self, request):
        farm = get_request_farm(request)
        label = (request.data.get("label") or "").strip()
        backup = create_farm_backup(farm=farm, user=request.user, label=label)
        return Response(
            FarmBackupSerializer(backup).data, status=status.HTTP_201_CREATED
        )


class BackupDetailView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("farm.settings", "audit.view", "users.manage")

    def get(self, request, id):
        farm = get_request_farm(request)
        backup = FarmBackup.objects.filter(id=id, farm=farm).first()
        if backup is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(FarmBackupDetailSerializer(backup).data)


class BackupDownloadView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("farm.settings", "users.manage")

    def get(self, request, id):
        farm = get_request_farm(request)
        backup = FarmBackup.objects.filter(id=id, farm=farm).first()
        if backup is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        import json

        body = json.dumps(backup.payload, ensure_ascii=False, indent=2)
        response = HttpResponse(body, content_type="application/json")
        response["Content-Disposition"] = (
            f'attachment; filename="backup-{farm.slug}-{backup.created_at.date()}.json"'
        )
        return response


class BackupRestoreView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("farm.settings", "users.manage")

    def post(self, request, id):
        farm = get_request_farm(request)
        backup = FarmBackup.objects.filter(id=id, farm=farm).first()
        if backup is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        report = restore_farm_backup(backup=backup, user=request.user)
        return Response({"report": report, "backup": FarmBackupSerializer(backup).data})


class SupportTicketListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("dashboard.view", "farm.settings", "audit.view"),
        "POST": ("dashboard.view",),
    }

    def get(self, request):
        farm = get_request_farm(request)
        qs = SupportTicket.objects.filter(farm=farm).select_related("created_by")[:100]
        return Response({"results": SupportTicketSerializer(qs, many=True).data})

    def post(self, request):
        farm = get_request_farm(request)
        ser = SupportTicketCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        ticket = create_support_ticket(
            farm=farm,
            user=request.user,
            subject=data["subject"],
            body=data["body"],
            category=data.get("category"),
        )
        try:
            notify_farm_devices(
                farm=farm,
                title="Nouveau ticket support",
                body=ticket.subject,
                data={"kind": "SUPPORT", "ticket_id": str(ticket.id)},
            )
        except Exception:
            pass
        return Response(
            SupportTicketSerializer(ticket).data, status=status.HTTP_201_CREATED
        )


class PushDeviceRegisterView(APIView):
    """Enregistre / met à jour un jeton Expo Push pour l’utilisateur courant."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "missions.self")

    def post(self, request):
        farm = get_request_farm(request)
        ser = PushDeviceRegisterSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        try:
            device = register_push_device(
                user=request.user,
                farm=farm,
                token=data["token"],
                platform=data.get("platform", ""),
                device_name=data.get("device_name", ""),
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PushDeviceSerializer(device).data, status=status.HTTP_200_OK)


class SupportTicketReplyView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("farm.settings", "users.manage")

    def post(self, request, id):
        farm = get_request_farm(request)
        ticket = SupportTicket.objects.filter(id=id, farm=farm).first()
        if ticket is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        ser = SupportTicketReplySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ticket = reply_support_ticket(
            ticket=ticket, user=request.user, reply=ser.validated_data["reply"]
        )
        return Response(SupportTicketSerializer(ticket).data)


def _visible_notifications(request, farm):
    """Les siennes, plus celles de toute la ferme pour le propriétaire et le gérant."""
    mine = Q(user=request.user)
    if user_has_permission(user=request.user, farm=farm, code="dashboard.view"):
        mine |= Q(user__isnull=True)
    return InAppNotification.objects.filter(mine, farm=farm)


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "missions.self")

    def get(self, request):
        farm = get_request_farm(request)
        unread_only = request.query_params.get("unread") == "1"
        qs = _visible_notifications(request, farm)
        if unread_only:
            qs = qs.filter(read_at__isnull=True)
        qs = qs[:100]
        return Response(
            {
                "results": InAppNotificationSerializer(qs, many=True).data,
                "unread_count": _visible_notifications(request, farm)
                .filter(read_at__isnull=True)
                .count(),
            }
        )


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "missions.self")

    def post(self, request, id=None):
        farm = get_request_farm(request)
        qs = _visible_notifications(request, farm)
        if id:
            qs = qs.filter(id=id)
        updated = qs.filter(read_at__isnull=True).update(read_at=timezone.now())
        return Response({"marked": updated})


class NotificationSyncView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "farm.settings")

    def post(self, request):
        farm = get_request_farm(request)
        created = sync_farm_notifications(farm=farm, user=request.user)
        return Response({"created": created})
