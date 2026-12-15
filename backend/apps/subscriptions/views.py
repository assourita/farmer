from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.farms.models import Farm

from .models import License, Subscription, SubscriptionPayment, SubscriptionPlan
from .permissions import IsPlatformAdmin
from .serializers import (
    CreateSubscriptionSerializer,
    GrantLifetimeSerializer,
    LicenseSerializer,
    PlatformFarmSerializer,
    RecordPaymentSerializer,
    SubscriptionActionSerializer,
    SubscriptionPaymentSerializer,
    SubscriptionPlanSerializer,
    SubscriptionSerializer,
)
from .services import ensure_default_plans, farm_has_saas_access


class PlanListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = SubscriptionPlanSerializer
    queryset = SubscriptionPlan.objects.all()


class PlanDetailView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = SubscriptionPlanSerializer
    queryset = SubscriptionPlan.objects.all()
    lookup_field = "id"


class PlatformFarmListView(generics.ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = PlatformFarmSerializer
    queryset = Farm.objects.all().select_related("license")


class PlatformFarmStatusView(APIView):
    """Suspend / réactive / archive une ferme (super-admin plateforme)."""

    permission_classes = [IsPlatformAdmin]

    def patch(self, request, id):
        farm = Farm.objects.filter(id=id).first()
        if farm is None:
            return Response({"detail": "Ferme introuvable."}, status=status.HTTP_404_NOT_FOUND)
        new_status = (request.data.get("status") or "").strip().upper()
        allowed = {Farm.Status.ACTIVE, Farm.Status.SUSPENDED, Farm.Status.ARCHIVED}
        if new_status not in allowed:
            return Response(
                {"detail": f"Statut invalide. Valeurs : {', '.join(sorted(allowed))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        farm.status = new_status
        farm.save(update_fields=["status", "updated_at"])
        return Response(PlatformFarmSerializer(farm).data)


class LicenseListView(generics.ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = LicenseSerializer
    queryset = License.objects.select_related("farm").all()


class SubscriptionListView(generics.ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = SubscriptionSerializer
    queryset = Subscription.objects.select_related("farm", "plan").all()


class GrantLifetimeView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        serializer = GrantLifetimeSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        license_obj = serializer.save()
        return Response(LicenseSerializer(license_obj).data, status=status.HTTP_201_CREATED)


class CreateSubscriptionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        serializer = CreateSubscriptionSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        try:
            subscription = serializer.save()
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            SubscriptionSerializer(subscription).data, status=status.HTTP_201_CREATED
        )


class RecordPaymentView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        serializer = RecordPaymentSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        payment = serializer.save()
        return Response(
            SubscriptionPaymentSerializer(payment).data, status=status.HTTP_201_CREATED
        )


class PaymentListView(generics.ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = SubscriptionPaymentSerializer
    queryset = SubscriptionPayment.objects.select_related("farm", "plan").all()


class SuspendSubscriptionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        serializer = SubscriptionActionSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        try:
            subscription = serializer.suspend()
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(SubscriptionSerializer(subscription).data)


class ReactivateSubscriptionView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        serializer = SubscriptionActionSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        subscription = serializer.reactivate()
        return Response(SubscriptionSerializer(subscription).data)


class SeedPlansView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        plans = ensure_default_plans()
        data = SubscriptionPlanSerializer(plans.values(), many=True).data
        return Response({"count": len(data), "plans": data})


class FarmAccessStatusView(APIView):
    """Authenticated farm member can check whether their active farm has SaaS access."""

    def get(self, request):
        farm = getattr(request, "active_farm", None)
        farm = farm if farm else None
        if farm is None:
            return Response(
                {"detail": "Aucune ferme active."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(
            {
                "farm_id": str(farm.id),
                "farm_name": farm.name,
                "has_saas_access": farm_has_saas_access(farm),
                "has_lifetime_license": farm.has_lifetime_license,
                "farm_status": farm.status,
            }
        )
