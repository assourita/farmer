from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from apps.common.api import FarmQuerysetMixin
from apps.permissions.rbac import HasFarmPermission

from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogListView(FarmQuerysetMixin, generics.ListAPIView):
    """Traçabilité des décisions sensibles — lecture seule."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("audit.view",)
    serializer_class = AuditLogSerializer
    queryset = AuditLog.objects.select_related("user")
    filterset_fields = ("action", "entity_type")
    search_fields = ("entity_id", "action", "entity_type")
    ordering_fields = ("created_at",)
