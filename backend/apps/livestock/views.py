from django.db import transaction
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from rest_framework.permissions import IsAuthenticated

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import Animal, WeightRecord
from .serializers import AnimalSerializer, WeightRecordSerializer


class AnimalListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("animals.view", "sales.manage"),
        "POST": ("animals.create", "animals.update"),
    }
    serializer_class = AnimalSerializer
    queryset = Animal.objects.select_related("species", "breed", "batch")
    filterset_fields = ("species", "breed", "sex", "status", "batch")
    search_fields = ("internal_id", "tag_number", "name")
    ordering_fields = ("created_at", "internal_id", "status")

    def get_queryset(self):
        qs = super().get_queryset().filter(is_archived=False)
        return qs

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_create(self, serializer):
        farm = self.get_farm()
        animal = serializer.save(farm=farm, created_by=self.request.user)
        log_action(
            user=self.request.user,
            farm=farm,
            action="CREATE",
            entity_type="Animal",
            entity_id=str(animal.id),
            new_value={"internal_id": animal.internal_id},
        )


class AnimalDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("animals.view",),
        "PUT": ("animals.update",),
        "PATCH": ("animals.update",),
    }
    serializer_class = AnimalSerializer
    queryset = Animal.objects.select_related("species", "breed", "batch")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_update(self, serializer):
        animal = serializer.save()
        log_action(
            user=self.request.user,
            farm=animal.farm,
            action="UPDATE",
            entity_type="Animal",
            entity_id=str(animal.id),
            new_value={"status": animal.status},
        )


class AnimalArchiveView(APIView):
    """Hard delete forbidden — archive instead."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("animals.update",)

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            animal = Animal.objects.get(id=id, farm=farm)
        except Animal.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        animal.is_archived = True
        if animal.status == Animal.Status.ACTIVE:
            animal.status = Animal.Status.ARCHIVED
        animal.save(update_fields=["is_archived", "status", "updated_at"])
        log_action(
            user=request.user,
            farm=farm,
            action="ARCHIVE",
            entity_type="Animal",
            entity_id=str(animal.id),
        )
        return Response(AnimalSerializer(animal, context={"farm": farm}).data)


class WeightRecordListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("animals.view",),
        "POST": ("animals.update",),
    }
    serializer_class = WeightRecordSerializer
    queryset = WeightRecord.objects.select_related("animal")
    filterset_fields = ("animal",)
    ordering = ("-recorded_at", "-created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    @transaction.atomic
    def perform_create(self, serializer):
        farm = self.get_farm()
        animal = serializer.validated_data["animal"]
        if animal.farm_id != farm.id:
            raise ValidationError({"animal": "Animal d'une autre ferme."})
        record = serializer.save(farm=farm, recorded_by=self.request.user)
        animal.current_weight_kg = record.weight_kg
        animal.save(update_fields=["current_weight_kg", "updated_at"])
