from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.passwords import temporary_password
from apps.accounts.security import SignupOpenOrPlatformAdmin, SignupThrottle
from apps.accounts.serializers import UserSerializer
from apps.audit.services import log_action
from apps.common.api import get_request_farm
from apps.permissions.catalog import ACTIVE_ROLE_CODES
from apps.permissions.models import Role
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import (
    get_active_membership,
    OWNER_GATED_ROLES,
    accessible_memberships,
    can_assign_role,
    membership_role_codes,
    provision_farm_roles,
    set_membership_roles,
    user_has_farm_access,
)

from .models import Farm, FarmMembership
from .onboarding import onboard_farm
from .regional import get_farm_settings
from .serializers import (
    FarmCreateSerializer,
    FarmMembershipSerializer,
    FarmOnboardSerializer,
    FarmSerializer,
    FarmSettingsSerializer,
)
from .services import add_owner_as_manager, create_farm_account

User = get_user_model()


def _membership_qs(farm):
    return (
        FarmMembership.objects.filter(farm=farm)
        .select_related("farm", "role", "user")
        .prefetch_related("roles", "roles__permissions", "role__permissions")
        .order_by("user__username")
    )


def _parse_role_codes(data) -> list[str]:
    codes = data.get("role_codes")
    if codes is None:
        single = (data.get("role_code") or "").strip()
        return [single] if single else []
    if isinstance(codes, str):
        codes = [c.strip() for c in codes.split(",") if c.strip()]
    return [str(c).strip() for c in codes if str(c).strip()]


def _actor_role_codes(*, user, farm) -> set[str]:
    membership = get_active_membership(user=user, farm=farm)
    if membership is None:
        return set()
    return membership_role_codes(membership)


def _is_owner(codes: set[str]) -> bool:
    return Role.SystemCode.OWNER in codes


def _membership_codes(membership: FarmMembership) -> set[str]:
    return membership_role_codes(membership)


# Rôles que seul le propriétaire peut attribuer / retirer.
_OWNER_GATED_ROLES = OWNER_GATED_ROLES


def _governance_error(
    *,
    actor_codes: set[str],
    target_codes: set[str],
    new_codes: set[str] | None = None,
    changing_active: bool = False,
) -> str | None:
    """
    - Super-admin plateforme = User.is_platform_admin (hors de cette API).
    - Seul OWNER nomme le gérant et attribue OWNER.
    """
    is_owner = _is_owner(actor_codes)

    if Role.SystemCode.OWNER in target_codes and not is_owner:
        return "Seul le propriétaire peut modifier un compte propriétaire."
    if changing_active and Role.SystemCode.OWNER in target_codes and not is_owner:
        return "Seul le propriétaire peut activer ou désactiver un compte propriétaire."

    if new_codes is None:
        return None

    added = new_codes - target_codes
    removed = target_codes - new_codes

    if (added | removed) & _OWNER_GATED_ROLES and not is_owner:
        if Role.SystemCode.FARM_MANAGER in (added | removed):
            return "Seul le propriétaire peut nommer ou révoquer le gérant."
        return "Seul le propriétaire peut attribuer ou retirer ce rôle."

    if not is_owner:
        return "Accès insuffisant pour modifier les rôles."

    return None


class MyFarmsView(generics.ListAPIView):
    serializer_class = FarmMembershipSerializer

    def get_queryset(self):
        return (
            accessible_memberships(self.request.user)
            .select_related("farm", "role", "user")
            .prefetch_related("roles", "roles__permissions", "role__permissions")
            .order_by("-is_default", "farm__name")
        )


class FarmOnboardView(APIView):
    """Crée ferme, comptes et paramètres en une transaction.

    Réservé à l'administrateur de la plateforme, sauf si l'inscription libre est
    ouverte (PUBLIC_SIGNUP).
    """

    permission_classes = [SignupOpenOrPlatformAdmin]
    throttle_classes = [SignupThrottle]

    def post(self, request):
        serializer = FarmOnboardSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            by_admin = bool(getattr(request.user, "is_platform_admin", False))
            result = onboard_farm(
                payload=serializer.validated_data, by_admin=by_admin
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        membership = result["membership"]
        # Prefetch for serializer
        membership = (
            FarmMembership.objects.filter(pk=membership.pk)
            .select_related("farm", "role", "user")
            .prefetch_related(
                "roles",
                "roles__permissions",
                "role__permissions",
                "farm__settings",
            )
            .first()
        )
        # L'administrateur reste sur son compte : pas de session au nom du propriétaire.
        session = (
            {}
            if by_admin
            else {"access": result["access"], "refresh": result["refresh"]}
        )
        return Response(
            {
                **session,
                "user": UserSerializer(result["user"]).data,
                "farm": FarmSerializer(result["farm"]).data,
                "membership": FarmMembershipSerializer(membership).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FarmCreateView(generics.CreateAPIView):
    permission_classes = [IsAuthenticated, SignupOpenOrPlatformAdmin]
    serializer_class = FarmCreateSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        farm = serializer.save()
        membership = add_owner_as_manager(farm=farm, user=request.user)
        log_action(
            user=request.user,
            farm=farm,
            action="CREATE",
            entity_type="Farm",
            entity_id=str(farm.id),
            new_value={"name": farm.name, "slug": farm.slug},
        )
        return Response(
            {
                "farm": FarmSerializer(farm).data,
                "membership": FarmMembershipSerializer(membership).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FarmDetailView(generics.RetrieveAPIView):
    serializer_class = FarmSerializer
    lookup_field = "id"

    def get_queryset(self):
        farm_ids = accessible_memberships(self.request.user).values("farm_id")
        return Farm.objects.filter(id__in=farm_ids)


class ActiveFarmView(APIView):
    def get(self, request):
        farm = getattr(request, "active_farm", None)
        farm = farm if farm else None
        if farm is None:
            return Response(
                {"detail": "Aucune ferme active."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not user_has_farm_access(user=request.user, farm=farm):
            return Response(
                {"detail": "Accès refusé à cette ferme."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(FarmSerializer(farm).data)

    def post(self, request):
        """Définir la ferme active / défaut parmi les memberships de l’utilisateur."""
        farm_id = request.data.get("farm_id")
        if not farm_id:
            return Response(
                {"detail": "farm_id requis."}, status=status.HTTP_400_BAD_REQUEST
            )
        membership = (
            accessible_memberships(request.user)
            .filter(farm_id=farm_id)
            .select_related("farm")
            .first()
        )
        if membership is None:
            return Response(
                {"detail": "Ferme inaccessible."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if membership.farm.status == Farm.Status.ARCHIVED:
            return Response(
                {"detail": "Ferme archivée."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        FarmMembership.objects.filter(user=request.user, is_active=True).update(
            is_default=False
        )
        membership.is_default = True
        membership.save(update_fields=["is_default", "updated_at"])
        return Response(
            {
                "farm": FarmSerializer(membership.farm).data,
                "membership": FarmMembershipSerializer(membership).data,
            }
        )


class FarmRolesView(APIView):
    """Rôles de la ferme : propriétaire, gérant et coursier."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("users.manage", "employees.manage")

    def get(self, request):
        farm = get_request_farm(request)
        # Une simple lecture : les rôles ne sont créés que s'il en manque un.
        roles = Role.objects.filter(farm=farm, is_system=True, code__in=ACTIVE_ROLE_CODES)
        found = {r.code: r for r in roles}
        if len(found) < len(ACTIVE_ROLE_CODES):
            found = provision_farm_roles(farm)
        roles = [found[code] for code in sorted(found)]
        actor = _actor_role_codes(user=request.user, farm=farm)
        return Response(
            [
                {
                    "code": r.code,
                    "name": r.name,
                    "can_approve_financial": r.can_approve_financial,
                    # Les écrans ne proposent que les rôles que l'utilisateur peut donner.
                    "assignable": can_assign_role(actor, r.code),
                }
                for r in roles
            ]
        )


class FarmMembersView(APIView):
    """List / invite memberships for the active farm (multi-rôles)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("users.manage",)

    def get(self, request):
        farm = get_request_farm(request)
        return Response(FarmMembershipSerializer(_membership_qs(farm), many=True).data)

    def post(self, request):
        farm = get_request_farm(request)
        username = (request.data.get("username") or "").strip()
        role_codes = _parse_role_codes(request.data)
        creating = str(request.data.get("create_account", "")).lower() in ("1", "true")
        if not username and not creating:
            return Response(
                {"detail": "Indiquez l'identifiant du compte."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not role_codes:
            return Response(
                {"detail": "Au moins un rôle est requis."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        actor_codes = _actor_role_codes(user=request.user, farm=farm)
        existing = (
            FarmMembership.objects.filter(farm=farm, user__username=username)
            .prefetch_related("roles", "role")
            .first()
        )
        target_codes = _membership_codes(existing) if existing else set()
        err = _governance_error(
            actor_codes=actor_codes,
            target_codes=target_codes,
            new_codes=set(role_codes),
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_403_FORBIDDEN)
        if creating:
            return self._create_account(request, farm, role_codes)
        user = User.objects.filter(username=username).first()
        if user is None:
            return Response(
                {"detail": "Utilisateur introuvable."},
                status=status.HTTP_404_NOT_FOUND,
            )
        farm_roles = provision_farm_roles(farm)
        role_objs = []
        for code in role_codes:
            role = farm_roles.get(code)
            if role is None:
                return Response(
                    {"detail": f"Rôle invalide: {code}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            role_objs.append(role)
        try:
            with transaction.atomic():
                membership, created = FarmMembership.objects.update_or_create(
                    farm=farm,
                    user=user,
                    defaults={"role": role_objs[0], "is_active": True},
                )
                set_membership_roles(membership=membership, role_objs=role_objs)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        log_action(
            user=request.user,
            farm=farm,
            action="CREATE" if created else "UPDATE",
            entity_type="FarmMembership",
            entity_id=str(membership.id),
            new_value={"username": username, "role_codes": role_codes},
        )
        membership = _membership_qs(farm).get(pk=membership.pk)
        return Response(
            FarmMembershipSerializer(membership).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


    @staticmethod
    def _create_account(request, farm, role_codes):
        """Compte neuf pour un gérant ou un coursier, avec un mot de passe provisoire."""
        try:
            membership, password = create_farm_account(
                farm=farm, actor=request.user, role_codes=role_codes, data=request.data
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        membership = _membership_qs(farm).get(pk=membership.pk)
        return Response(
            {
                **FarmMembershipSerializer(membership).data,
                "temporary_password": password,
            },
            status=status.HTTP_201_CREATED,
        )


class FarmMemberDetailView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("users.manage",)

    def patch(self, request, id):
        farm = get_request_farm(request)
        membership = _membership_qs(farm).filter(id=id).first()
        if membership is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        actor_codes = _actor_role_codes(user=request.user, farm=farm)
        target_codes = _membership_codes(membership)
        role_codes = request.data.get("role_codes")
        role_code = request.data.get("role_code")
        is_active = request.data.get("is_active")
        new_codes = None
        if role_codes is not None or role_code:
            codes = (
                _parse_role_codes({"role_codes": role_codes})
                if role_codes is not None
                else _parse_role_codes({"role_code": role_code})
            )
            new_codes = set(codes)
        err = _governance_error(
            actor_codes=actor_codes,
            target_codes=target_codes,
            new_codes=new_codes,
            changing_active=is_active is not None,
        )
        if err:
            return Response({"detail": err}, status=status.HTTP_403_FORBIDDEN)
        if role_codes is not None or role_code:
            farm_roles = provision_farm_roles(farm)
            role_objs = []
            for code in codes:
                role = farm_roles.get(code)
                if role is None:
                    return Response(
                        {"detail": f"Rôle invalide: {code}"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                role_objs.append(role)
            try:
                set_membership_roles(membership=membership, role_objs=role_objs)
            except ValueError as exc:
                return Response(
                    {"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST
                )
        if is_active is not None:
            membership.is_active = bool(is_active)
            membership.save(update_fields=["is_active", "updated_at"])
        log_action(
            user=request.user,
            farm=farm,
            action="UPDATE",
            entity_type="FarmMembership",
            entity_id=str(membership.id),
            new_value={
                "role_codes": sorted(
                    membership.roles.values_list("code", flat=True)
                ),
                "is_active": membership.is_active,
            },
        )
        membership = _membership_qs(farm).get(pk=membership.pk)
        return Response(FarmMembershipSerializer(membership).data)


class FarmMemberPasswordView(APIView):
    """Donne un mot de passe provisoire à un collaborateur (affiché une fois)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("users.manage",)

    def post(self, request, id):
        farm = get_request_farm(request)
        membership = _membership_qs(farm).filter(id=id).first()
        if membership is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        target = membership.user
        error = self._refusal(request.user, farm, membership)
        if error:
            return Response({"detail": error}, status=status.HTTP_403_FORBIDDEN)
        password = temporary_password()
        target.set_password(password)
        target.must_change_password = True
        target.save(update_fields=["password", "must_change_password"])
        log_action(
            user=request.user,
            farm=farm,
            action="UPDATE",
            entity_type="FarmMembership",
            entity_id=str(membership.id),
            new_value={"username": target.username, "password_reset": True},
        )
        return Response({"username": target.username, "temporary_password": password})

    @staticmethod
    def _refusal(actor, farm, membership) -> str | None:
        target = membership.user
        if target.pk == actor.pk:
            return "Changez votre propre mot de passe depuis votre profil."
        if target.is_platform_admin or target.is_staff or target.is_superuser:
            return "Ce compte est géré par la plateforme."
        # Un mot de passe ouvre toutes les fermes du compte, pas seulement celle-ci.
        if FarmMembership.objects.filter(user=target).exclude(farm=farm).exists():
            return (
                "Ce compte appartient aussi à une autre ferme : "
                "la personne doit utiliser « Mot de passe oublié »."
            )
        # Même règle que pour nommer la personne.
        gated = _membership_codes(membership) & _OWNER_GATED_ROLES
        if gated and not _is_owner(_actor_role_codes(user=actor, farm=farm)):
            return "Seul le propriétaire peut réinitialiser ce compte."
        return None


class FarmSettingsView(APIView):
    """GET / PATCH paramètres régionaux de la ferme active."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("farm.settings",)

    def get(self, request):
        farm = get_request_farm(request)
        settings = get_farm_settings(farm)
        return Response(FarmSettingsSerializer(settings).data)

    def patch(self, request):
        farm = get_request_farm(request)
        settings = get_farm_settings(farm)
        serializer = FarmSettingsSerializer(settings, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        profile = request.data.get("profile")
        if isinstance(profile, dict):
            ser = FarmSerializer(farm, data=profile, partial=True)
            ser.is_valid(raise_exception=True)
            ser.save()
        serializer.save()
        log_action(
            user=request.user,
            farm=farm,
            action="UPDATE",
            entity_type="FarmSettings",
            entity_id=str(settings.id),
            new_value=serializer.data,
        )
        return Response(serializer.data)
