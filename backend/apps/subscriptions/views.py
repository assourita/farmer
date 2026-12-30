from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.passwords import temporary_password
from apps.audit.services import log_action
from apps.common.api import get_request_farm
from apps.farms.models import Farm, FarmMembership
from apps.farms.regional import get_farm_settings
from apps.farms.serializers import FarmSerializer, FarmSettingsSerializer
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import active_role_q
from apps.support.models import SupportTicket
from apps.support.serializers import SupportTicketSerializer
from apps.support.services import reply_support_ticket

from .models import License, Subscription, SubscriptionPayment, SubscriptionPlan
from .permissions import IsPlatformAdmin
from .serializers import (
    CreateSubscriptionSerializer,
    GrantLifetimeSerializer,
    LicenseSerializer,
    PlatformFarmSerializer,
    RecordPaymentSerializer,
    RenewalRequestSerializer,
    SubscriptionActionSerializer,
    SubscriptionPaymentSerializer,
    SubscriptionPlanSerializer,
    SubscriptionSerializer,
)
from .services import (
    current_subscription,
    decide_payment,
    ensure_default_plans,
    farm_has_saas_access,
    request_renewal,
)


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


class MySubscriptionView(APIView):
    """Le propriétaire suit l'abonnement de sa ferme et demande son renouvellement."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("subscription.manage",)
    allow_when_suspended = True

    def get(self, request):
        farm = get_request_farm(request)
        access = farm_has_saas_access(farm)
        farm.refresh_from_db()
        if not SubscriptionPlan.objects.exists():
            ensure_default_plans()
        license_obj = License.objects.filter(farm=farm).first()
        current = current_subscription(farm)
        plans = SubscriptionPlan.objects.filter(is_active=True).exclude(
            billing_period=SubscriptionPlan.BillingPeriod.CUSTOM
        )
        return Response(
            {
                "farm_name": farm.name,
                "farm_status": farm.status,
                "has_access": access,
                "lifetime": farm.has_lifetime_license,
                "license": (
                    {
                        "type": license_obj.license_type,
                        "type_label": license_obj.get_license_type_display(),
                        "status": license_obj.status,
                        "status_label": license_obj.get_status_display(),
                        "ends_at": license_obj.ends_at,
                    }
                    if license_obj
                    else None
                ),
                "subscription": SubscriptionSerializer(current).data if current else None,
                "plans": SubscriptionPlanSerializer(plans, many=True).data,
                "payments": SubscriptionPaymentSerializer(
                    farm.subscription_payments.select_related("plan", "farm")[:24], many=True
                ).data,
            }
        )

    def post(self, request):
        farm = get_request_farm(request)
        ser = RenewalRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            payment = request_renewal(farm=farm, user=request.user, **ser.validated_data)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            SubscriptionPaymentSerializer(payment).data, status=status.HTTP_201_CREATED
        )


class DecidePaymentView(APIView):
    permission_classes = [IsPlatformAdmin]
    accept = True

    def post(self, request, id):
        try:
            payment = decide_payment(
                payment_id=id,
                user=request.user,
                accept=self.accept,
                note=str(request.data.get("note") or ""),
            )
        except SubscriptionPayment.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(SubscriptionPaymentSerializer(payment).data)


def _farm_sheet(farm) -> dict:
    members = (
        FarmMembership.objects.filter(active_role_q(), farm=farm)
        .select_related("user", "role")
        .prefetch_related("roles")
        .distinct()
        .order_by("user__username")
    )
    return {
        **PlatformFarmSerializer(farm).data,
        "profile": FarmSerializer(farm).data,
        "settings": FarmSettingsSerializer(get_farm_settings(farm)).data,
        "members": [
            {
                "id": str(m.id),
                "username": m.user.username,
                "name": m.user.get_full_name() or m.user.username,
                "phone": m.user.phone,
                "roles": sorted({r.name for r in m.roles.all()} or {m.role.name}),
                "is_active": m.is_active,
                "last_login": m.user.last_login,
            }
            for m in members
        ],
    }


class PlatformFarmDetailView(APIView):
    """Fiche, paramètres et comptes d'une ferme, pour l'administrateur de la plateforme."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request, id):
        return Response(_farm_sheet(get_object_or_404(Farm, id=id)))

    def patch(self, request, id):
        farm = get_object_or_404(Farm, id=id)
        for key, serializer, target in (
            ("profile", FarmSerializer, farm),
            ("settings", FarmSettingsSerializer, get_farm_settings(farm)),
        ):
            data = request.data.get(key)
            if isinstance(data, dict):
                ser = serializer(target, data=data, partial=True)
                ser.is_valid(raise_exception=True)
                ser.save()
                log_action(
                    user=request.user,
                    farm=farm,
                    action="UPDATE",
                    entity_type="FarmSettings" if key == "settings" else "Farm",
                    entity_id=str(target.id),
                    new_value=data,
                )
        return Response(_farm_sheet(Farm.objects.get(pk=farm.pk)))


class PlatformMemberPasswordView(APIView):
    """Mot de passe provisoire pour débloquer un propriétaire ou un gérant."""

    permission_classes = [IsPlatformAdmin]

    def post(self, request, id, member_id):
        membership = get_object_or_404(
            FarmMembership.objects.select_related("user"), id=member_id, farm_id=id
        )
        target = membership.user
        if target.is_platform_admin or target.is_staff or target.is_superuser:
            return Response(
                {"detail": "Ce compte administrateur ne se réinitialise pas ici."},
                status=status.HTTP_403_FORBIDDEN,
            )
        password = temporary_password()
        target.set_password(password)
        target.must_change_password = True
        target.save(update_fields=["password", "must_change_password"])
        log_action(
            user=request.user,
            farm=membership.farm,
            action="UPDATE",
            entity_type="FarmMembership",
            entity_id=str(membership.id),
            new_value={"username": target.username, "password_reset": True},
        )
        return Response({"username": target.username, "temporary_password": password})


class PlatformTicketListView(APIView):
    """Demandes d'aide de toutes les fermes."""

    permission_classes = [IsPlatformAdmin]

    def get(self, request):
        tickets = SupportTicket.objects.select_related("farm", "created_by")[:200]
        return Response(
            [{**SupportTicketSerializer(t).data, "farm_name": t.farm.name} for t in tickets]
        )


class PlatformTicketReplyView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request, id):
        ticket = get_object_or_404(SupportTicket, id=id)
        reply = str(request.data.get("reply") or "").strip()
        if not reply:
            return Response(
                {"detail": "Écrivez votre réponse."}, status=status.HTTP_400_BAD_REQUEST
            )
        ticket = reply_support_ticket(ticket=ticket, user=request.user, reply=reply)
        return Response({**SupportTicketSerializer(ticket).data, "farm_name": ticket.farm.name})
