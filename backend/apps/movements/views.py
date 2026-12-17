from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin
from apps.permissions.rbac import HasFarmPermission

from .models import AnimalMovement
from .serializers import AnimalMovementSerializer
from .services import record_movement


class MovementListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("animals.view", "batches.view"),
        "POST": ("animals.update", "batches.manage"),
    }
    serializer_class = AnimalMovementSerializer
    queryset = AnimalMovement.objects.select_related("animal", "batch")
    filterset_fields = ("movement_type", "animal", "batch")
    ordering_fields = ("moved_at", "created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        farm = self.get_farm()
        movement = record_movement(
            farm=farm,
            data=serializer.validated_data,
            user=request.user,
        )
        log_action(
            user=request.user,
            farm=farm,
            action="CREATE",
            entity_type="AnimalMovement",
            entity_id=str(movement.id),
            new_value={"type": movement.movement_type},
        )
        return Response(
            AnimalMovementSerializer(movement).data, status=status.HTTP_201_CREATED
        )


class MovementDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "batches.view")
    serializer_class = AnimalMovementSerializer
    queryset = AnimalMovement.objects.select_related("animal", "batch")
    lookup_field = "id"
