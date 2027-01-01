"""Permission helpers. Always enforce on the backend."""

from contextlib import contextmanager
from contextvars import ContextVar

from django.db.models import Q

from apps.farms.models import FarmMembership
from apps.permissions.catalog import (
    ACTIVE_ROLE_CODES,
    PERMISSION_CATALOG,
    ROLE_PERMISSION_MAP,
    SYSTEM_ROLE_DEFS,
)
from apps.permissions.models import Permission, Role


# Adhésions déjà lues pendant la requête HTTP en cours. Une page vérifie les droits
# plusieurs fois ; sans cela, chaque vérification refait les mêmes lectures en base.
_request_memberships: ContextVar[dict | None] = ContextVar(
    "request_memberships", default=None
)


@contextmanager
def membership_cache():
    token = _request_memberships.set({})
    try:
        yield
    finally:
        _request_memberships.reset(token)


def forget_memberships(**_kwargs):
    """Un rôle ou une adhésion vient de changer : les droits sont relus."""
    cache = _request_memberships.get()
    if cache is not None:
        cache.clear()


def ensure_default_permissions():
    """Upsert global permission catalog."""
    by_code = {p.code: p for p in Permission.objects.all()}
    missing, changed = [], []
    for code, name, category in PERMISSION_CATALOG:
        perm = by_code.get(code)
        if perm is None:
            missing.append(Permission(code=code, name=name, category=category))
        elif (perm.name, perm.category) != (name, category):
            perm.name, perm.category = name, category
            changed.append(perm)
    if changed:
        Permission.objects.bulk_update(changed, ["name", "category"])
    if missing:
        Permission.objects.bulk_create(missing, ignore_conflicts=True)
        by_code = {p.code: p for p in Permission.objects.all()}
    return by_code


def sync_role_permissions(role: Role, perms: dict | None = None):
    """Attach default permissions for a known system role code."""
    codes = ROLE_PERMISSION_MAP.get(role.code, ())
    if not codes:
        return role
    if perms is None:
        perms = ensure_default_permissions()
    role.permissions.set([perms[c] for c in codes if c in perms])
    return role


def provision_farm_roles(farm):
    """Crée ou met à jour les rôles en service et leurs permissions."""
    perms = ensure_default_permissions()
    roles = {}
    for code, name, can_approve in SYSTEM_ROLE_DEFS:
        wanted = {"name": name, "is_system": True, "can_approve_financial": can_approve}
        role, created = Role.objects.get_or_create(
            farm=farm, code=code, defaults=wanted
        )
        if not created and any(getattr(role, k) != v for k, v in wanted.items()):
            for k, v in wanted.items():
                setattr(role, k, v)
            role.save()
        sync_role_permissions(role, perms)
        roles[code] = role
    return roles


def refresh_outdated_roles() -> int:
    """Aligne les fermes existantes quand le catalogue des droits a changé."""
    outdated = {
        role.farm_id: role.farm
        for role in Role.objects.filter(
            farm__isnull=False, is_system=True, code__in=ACTIVE_ROLE_CODES
        )
        .select_related("farm")
        .prefetch_related("permissions")
        if {p.code for p in role.permissions.all()}
        != set(ROLE_PERMISSION_MAP.get(role.code, ()))
    }
    for farm in outdated.values():
        provision_farm_roles(farm)
    return len(outdated)


def get_active_membership(*, user, farm) -> FarmMembership | None:
    if not user or not user.is_authenticated or farm is None:
        return None
    cache = _request_memberships.get()
    key = (user.pk, farm.pk)
    if cache is not None and key in cache:
        return cache[key]
    membership = (
        FarmMembership.objects.select_related("role")
        .prefetch_related("roles", "roles__permissions", "role__permissions")
        .filter(active_role_q(), user=user, farm=farm, is_active=True)
        .distinct()
        .first()
    )
    if cache is not None:
        cache[key] = membership
    return membership


def active_role_q(prefix: str = "") -> Q:
    """Adhésions qui ouvrent l'application : propriétaire, gérant ou coursier.

    Les comptes des anciens rôles (employé, vétérinaire, comptable…) restent en
    base avec leur historique, mais n'ont plus accès à la ferme.
    """
    return Q(**{f"{prefix}role__code__in": ACTIVE_ROLE_CODES}) | Q(
        **{f"{prefix}roles__code__in": ACTIVE_ROLE_CODES}
    )


def accessible_memberships(user):
    """Adhésions actives de l'utilisateur avec un rôle encore en service."""
    ids = FarmMembership.objects.filter(
        active_role_q(), user=user, is_active=True
    ).values("pk")
    return FarmMembership.objects.filter(pk__in=ids)


def lost_access_with_role(user) -> bool:
    """Compte rattaché à une ferme, mais seulement par d'anciens rôles."""
    if user.is_platform_admin or user.is_staff or user.is_superuser:
        return False
    return (
        FarmMembership.objects.filter(user=user, is_active=True).exists()
        and not accessible_memberships(user).exists()
    )


def membership_role_codes(membership: FarmMembership) -> set[str]:
    """Rôles en service de l'adhésion (principal + cumul) ; anciens rôles ignorés."""
    codes = set()
    if membership.role_id:
        codes.add(membership.role.code)
    codes.update(r.code for r in membership.roles.all())
    return codes & ACTIVE_ROLE_CODES


def user_can_approve_financial(*, user, farm) -> bool:
    """Seul le propriétaire approuve les engagements financiers et les paiements."""
    membership = get_active_membership(user=user, farm=farm)
    if membership is None:
        return False
    return Role.SystemCode.OWNER in membership_role_codes(membership)


def user_has_farm_access(*, user, farm) -> bool:
    if not user or not user.is_authenticated or farm is None:
        return False
    return get_active_membership(user=user, farm=farm) is not None


def get_user_permission_codes(*, user, farm) -> set[str]:
    """Union of permissions from all roles on the active membership."""
    membership = get_active_membership(user=user, farm=farm)
    if membership is None:
        return set()
    codes: set[str] = set()
    if membership.role_id and membership.role.code in ACTIVE_ROLE_CODES:
        codes.update(p.code for p in membership.role.permissions.all())
    for role in membership.roles.all():
        if role.code in ACTIVE_ROLE_CODES:
            codes.update(p.code for p in role.permissions.all())
    return codes


def user_has_permission(*, user, farm, code: str) -> bool:
    if not code:
        return True
    # L'approbation financière reste verrouillée sur le propriétaire.
    if code in {"purchases.approve", "finance.approve"}:
        return user_can_approve_financial(user=user, farm=farm)
    return code in get_user_permission_codes(user=user, farm=farm)


def user_has_any_permission(*, user, farm, codes: tuple[str, ...] | list[str]) -> bool:
    if not codes:
        return user_has_farm_access(user=user, farm=farm)
    return any(user_has_permission(user=user, farm=farm, code=c) for c in codes)


def set_membership_roles(*, membership: FarmMembership, role_objs: list[Role]) -> FarmMembership:
    """Assign cumulative roles; primary prefers FARM_MANAGER."""
    if not role_objs:
        raise ValueError("Au moins un rôle est requis.")
    codes = {r.code for r in role_objs}
    if Role.SystemCode.COURIER in codes:
        if len(codes) > 1:
            raise ValueError("Un coursier n'a pas d'autre rôle dans la ferme.")
        if (
            accessible_memberships(membership.user)
            .exclude(farm_id=membership.farm_id)
            .exists()
        ):
            raise ValueError("Un coursier est rattaché à une seule ferme.")
    elif (
        accessible_memberships(membership.user)
        .filter(role__code=Role.SystemCode.COURIER)
        .exclude(farm_id=membership.farm_id)
        .exists()
    ):
        raise ValueError("Ce compte est celui d'un coursier d'une autre ferme.")
    manager = next(
        (r for r in role_objs if r.code == Role.SystemCode.FARM_MANAGER), None
    )
    primary = manager or role_objs[0]
    membership.role = primary
    membership.save(update_fields=["role", "updated_at"])
    membership.roles.set(role_objs)
    return membership


# Rôles que seul le propriétaire attribue ou retire.
OWNER_GATED_ROLES = ACTIVE_ROLE_CODES


def actor_role_codes(*, user, farm) -> set[str]:
    membership = get_active_membership(user=user, farm=farm)
    return membership_role_codes(membership) if membership else set()


def can_assign_role(actor_codes: set[str], code: str) -> bool:
    return Role.SystemCode.OWNER in actor_codes and code in ACTIVE_ROLE_CODES
