from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated

from apps.common.api import FarmQuerysetMixin
from apps.permissions.rbac import HasFarmPermission

from .models import Building, Enclosure, FacilityZone, PoultryType
from .serializers import (
    BuildingSerializer,
    EnclosureSerializer,
    FacilityZoneSerializer,
    PoultryTypeSerializer,
)

# Bâtiments et enclos : le gérant les tient à jour, le propriétaire aussi.
READ = ("dashboard.view",)
WRITE = ("farm.settings", "batches.manage")


class ZoneListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "POST": WRITE,
    }
    serializer_class = FacilityZoneSerializer
    queryset = FacilityZone.objects.all()
    search_fields = ("code", "name")


class ZoneDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "PUT": WRITE,
        "PATCH": WRITE,
    }
    serializer_class = FacilityZoneSerializer
    queryset = FacilityZone.objects.all()
    lookup_field = "id"


class PoultryTypeMixin(FarmQuerysetMixin):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "POST": WRITE,
        "PATCH": WRITE,
        "DELETE": WRITE,
    }
    serializer_class = PoultryTypeSerializer
    queryset = PoultryType.objects.all()

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class PoultryTypeListCreateView(PoultryTypeMixin, generics.ListCreateAPIView):
    """Types d'enclos pour les volailles : jeunes, pondeuses, chair…"""


class PoultryTypeDetailView(PoultryTypeMixin, generics.RetrieveUpdateDestroyAPIView):
    http_method_names = ["get", "patch", "delete", "head", "options"]
    lookup_field = "id"

    def perform_destroy(self, instance):
        used = instance.buildings.filter(is_active=True).values_list("name", flat=True)
        if used:
            raise ValidationError(
                {"detail": f"Type encore utilisé par : {', '.join(used)}."}
            )
        instance.delete()


class BuildingListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "POST": WRITE,
    }
    serializer_class = BuildingSerializer
    queryset = Building.objects.select_related("zone", "poultry_type")
    filterset_fields = ("zone", "building_type", "poultry_type", "is_active")
    search_fields = ("code", "name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class BuildingDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "PUT": WRITE,
        "PATCH": WRITE,
    }
    serializer_class = BuildingSerializer
    queryset = Building.objects.select_related("zone", "poultry_type")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class EnclosureListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "POST": WRITE,
    }
    serializer_class = EnclosureSerializer
    queryset = Enclosure.objects.select_related("building").prefetch_related(
        "allowed_species"
    )
    filterset_fields = ("building", "enclosure_type", "is_active")
    search_fields = ("code", "name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class EnclosureDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "SAFE": READ,
        "PUT": WRITE,
        "PATCH": WRITE,
    }
    serializer_class = EnclosureSerializer
    queryset = Enclosure.objects.select_related("building").prefetch_related(
        "allowed_species"
    )
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx
