from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.notifications.services import send_message
from apps.permissions.rbac import HasFarmPermission

from .models import MarketListing, MarketOffer
from .serializers import ListingSerializer, OfferSerializer, PublicListingSerializer, PublicOfferSerializer

READ = ("sales.view", "sales.manage")
WRITE = ("sales.manage",)


class OfferThrottle(AnonRateThrottle):
    scope = "market_offer"
    rate = "10/hour"


class PublicListingListView(generics.ListAPIView):
    """Annonces ouvertes de toutes les fermes (page publique « Marché »)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    serializer_class = PublicListingSerializer
    search_fields = ("title", "description", "region", "species__name")
    filterset_fields = ("species",)

    def get_queryset(self):
        return MarketListing.objects.filter(status=MarketListing.Status.OPEN).select_related(
            "farm", "species"
        )


class PublicListingDetailView(generics.RetrieveAPIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    serializer_class = PublicListingSerializer
    lookup_field = "id"

    def get_queryset(self):
        return MarketListing.objects.filter(status=MarketListing.Status.OPEN).select_related(
            "farm", "species"
        )


class PublicOfferCreateView(APIView):
    """Un acheteur propose un prix ; la ferme est prévenue par message."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [OfferThrottle]

    def post(self, request, id):
        listing = get_object_or_404(MarketListing, id=id, status=MarketListing.Status.OPEN)
        ser = PublicOfferSerializer(data=request.data, context={"listing": listing})
        ser.is_valid(raise_exception=True)
        offer = ser.save(listing=listing)
        _notify_farm(listing, offer)
        return Response(
            {"detail": "Offre envoyée. La ferme vous rappellera.", "id": str(offer.id)},
            status=status.HTTP_201_CREATED,
        )


def _farm_contacts(farm):
    """Propriétaire, gérant et commerciaux qui ont un numéro."""
    from django.db.models import Q

    from apps.farms.models import FarmMembership

    codes = ("OWNER", "FARM_MANAGER", "SALES")
    phones = []
    for m in (
        FarmMembership.objects.filter(Q(role__code__in=codes) | Q(roles__code__in=codes), farm=farm, is_active=True)
        .select_related("user")
        .distinct()
    ):
        phone = getattr(m.user, "phone", "")
        if phone and phone not in phones:
            phones.append(phone)
    return phones


def _notify_farm(listing, offer):
    text = (
        f"Nouvelle offre sur « {listing.title} » : {offer.quantity} {listing.unit} à "
        f"{int(offer.unit_price_xof):,} FCFA par {offer.buyer_name} ({offer.buyer_phone})."
    ).replace(",", " ")
    for phone in _farm_contacts(listing.farm):
        send_message(
            to=phone, message=text, kind="MARKET_OFFER", farm=listing.farm, reference=str(offer.id)
        )


class ListingListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": READ, "POST": WRITE}
    serializer_class = ListingSerializer
    queryset = MarketListing.objects.select_related("batch").prefetch_related("offers")
    filterset_fields = ("status",)

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_create(self, serializer):
        serializer.save(farm=self.get_farm(), created_by=self.request.user)


class ListingDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {"GET": READ, "PATCH": WRITE, "PUT": WRITE}
    serializer_class = ListingSerializer
    queryset = MarketListing.objects.select_related("batch").prefetch_related("offers")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class ListingOffersView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = READ

    def get(self, request, id):
        listing = get_object_or_404(MarketListing, id=id, farm=get_request_farm(request))
        return Response(OfferSerializer(listing.offers.all(), many=True).data)


class OfferDecisionView(APIView):
    """Accepter (l'annonce passe « réservée ») ou refuser une offre."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = WRITE

    @transaction.atomic
    def post(self, request, id):
        farm = get_request_farm(request)
        offer = get_object_or_404(
            MarketOffer.objects.select_for_update().select_related("listing"),
            id=id, listing__farm=farm,
        )
        decision = request.data.get("decision")
        if decision not in ("accept", "reject"):
            return Response({"detail": "decision = accept ou reject."}, status=400)
        if offer.status != MarketOffer.Status.NEW:
            return Response({"detail": "Offre déjà traitée."}, status=409)
        offer.status = MarketOffer.Status.ACCEPTED if decision == "accept" else MarketOffer.Status.REJECTED
        offer.answered_at = timezone.now()
        offer.save(update_fields=["status", "answered_at", "updated_at"])
        listing = offer.listing
        if decision == "accept":
            listing.status = MarketListing.Status.RESERVED
            listing.save(update_fields=["status", "updated_at"])
            send_message(
                to=offer.buyer_phone,
                message=(
                    f"{farm.name} accepte votre offre pour « {listing.title} » "
                    f"({offer.quantity} {listing.unit}). La ferme vous contacte pour la livraison."
                ),
                kind="MARKET_OFFER_ACCEPTED", farm=farm, reference=str(offer.id),
            )
        return Response(OfferSerializer(offer).data)
