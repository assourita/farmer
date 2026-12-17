from django.db.models import Q
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import Breed, Species
from .serializers import BreedCreateSerializer, BreedSerializer, SpeciesSerializer
from .services import ensure_default_species_and_breeds


class SpeciesListView(generics.ListAPIView):
    serializer_class = SpeciesSerializer
    queryset = Species.objects.filter(is_active=True)
    pagination_class = None


class BreedListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    """List system breeds + farm breeds; create farm-scoped breeds."""

    # Lecture : tout membre de la ferme (référentiel partagé).
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "POST": ("species.manage",),
    }

    def get_serializer_class(self):
        if self.request.method == "POST":
            return BreedCreateSerializer
        return BreedSerializer

    def get_queryset(self):
        farm = self.get_farm()
        qs = Breed.objects.filter(Q(farm__isnull=True) | Q(farm=farm)).select_related(
            "species"
        )
        species_id = self.request.query_params.get("species")
        if species_id:
            qs = qs.filter(species_id=species_id)
        return qs.filter(is_active=True)

    def perform_create(self, serializer):
        farm = self.get_farm()
        serializer.save(farm=farm)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        breed = serializer.instance
        return Response(BreedSerializer(breed).data, status=status.HTTP_201_CREATED)


class BreedDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "PUT": ("species.manage",),
        "PATCH": ("species.manage",),
    }
    serializer_class = BreedSerializer
    lookup_field = "id"

    def get_queryset(self):
        farm = self.get_farm()
        return Breed.objects.filter(farm=farm).select_related("species")

    def perform_update(self, serializer):
        # Soft-disable instead of hard rules for system breeds (not in this queryset).
        serializer.save()


class SeedSpeciesView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("species.manage", "animals.create", "batches.manage")

    def post(self, request):
        get_request_farm(request)  # require farm membership context
        result = ensure_default_species_and_breeds()
        return Response(
            {
                "species": SpeciesSerializer(result["species"].values(), many=True).data,
                "breeds_count": len(result["breeds"]),
            }
        )
