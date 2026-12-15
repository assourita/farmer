from rest_framework import generics

from apps.common.api import FarmQuerysetMixin, assert_same_farm

from .models import BusinessPartner, PartnerContact
from .serializers import BusinessPartnerSerializer, PartnerContactSerializer


class PartnerListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    serializer_class = BusinessPartnerSerializer
    queryset = BusinessPartner.objects.all()
    filterset_fields = ("partner_type", "is_active")
    search_fields = ("name", "phone", "city")


class PartnerDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    serializer_class = BusinessPartnerSerializer
    queryset = BusinessPartner.objects.all()
    lookup_field = "id"


class PartnerContactListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    serializer_class = PartnerContactSerializer
    queryset = PartnerContact.objects.select_related("partner")
    filterset_fields = ("partner",)

    def perform_create(self, serializer):
        farm = self.get_farm()
        partner = serializer.validated_data["partner"]
        assert_same_farm(partner, farm=farm)
        serializer.save(farm=farm)
