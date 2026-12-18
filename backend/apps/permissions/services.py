"""Permission helpers. Always enforce on the backend."""

from apps.farms.models import FarmMembership
from apps.permissions.catalog import (
    PERMISSION_CATALOG,
    ROLE_PERMISSION_MAP,
    SYSTEM_ROLE_DEFS,
)
from apps.permissions.models import Permission, Role


def ensure_default_permissions():
    """Upsert global permission catalog."""
    by_code = {}
    for code, name, category in PERMISSION_CATALOG:
        obj, _ = Permission.objects.update_or_create(
            code=code,
            defaults={"name": name, "category": category, "description": ""},
        )
        by_code[code] = obj
    return by_code


def sync_role_permissions(role: Role):
    """Attach default permissions for a known system role code."""
    codes = ROLE_PERMISSION_MAP.get(role.code, ())
    if not codes:
        return role
    perms = ensure_default_permissions()
    wanted = [perms[c] for c in codes if c in perms]
    role.permissions.set(wanted)
    return role


def provision_farm_roles(farm):
    """Create/update the nine system roles and sync their permissions."""
    ensure_default_permissions()
    roles = {}
    for code, name, can_approve in SYSTEM_ROLE_DEFS:
        role, _ = Role.objects.get_or_create(
            farm=farm,
            code=code,
            defaults={
                "name": name,
                "is_system": True,
                "can_approve_financial": can_approve,
            },
        )
        role.can_approve_financial = can_approve
        role.is_system = True
        role.name = name
        role.save()
        sync_role_permissions(role)
        roles[code] = role
    return roles


def get_active_membership(*, user, farm) -> FarmMembership | None:
    if not user or not user.is_authenticated or farm is None:
        return None
    return (
        FarmMembership.objects.select_related("role")
        .prefetch_related("roles", "roles__permissions", "role__permissions")
        .filter(user=user, farm=farm, is_active=True)
        .first()
    )


def membership_role_codes(membership: FarmMembership) -> set[str]:
    """Union of primary role + M2M roles."""
    codes = set()
    if membership.role_id:
        codes.add(membership.role.code)
    codes.update(membership.roles.values_list("code", flat=True))
    return codes


def user_can_approve_financial(*, user, farm) -> bool:
    """Only if the user holds FARM_MANAGER among their (possibly multiple) roles."""
    membership = get_active_membership(user=user, farm=farm)
    if membership is None:
        return False
    return Role.SystemCode.FARM_MANAGER in membership_role_codes(membership)


def user_has_farm_access(*, user, farm) -> bool:
    if not user or not user.is_authenticated or farm is None:
        return False
    return FarmMembership.objects.filter(
        user=user, farm=farm, is_active=True
    ).exists()


def get_user_permission_codes(*, user, farm) -> set[str]:
    """Union of permissions from all roles on the active membership."""
    membership = get_active_membership(user=user, farm=farm)
    if membership is None:
        return set()
    codes: set[str] = set()
    if membership.role_id:
        codes.update(membership.role.permissions.values_list("code", flat=True))
    for role in membership.roles.all():
        codes.update(role.permissions.values_list("code", flat=True))
    return codes


def user_has_permission(*, user, farm, code: str) -> bool:
    if not code:
        return True
    # Financial approval remains hard-locked to gérant (even with multi-role).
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
    # Never allow can_approve on non-manager role objects (Role.save already enforces).
    manager = next(
        (r for r in role_objs if r.code == Role.SystemCode.FARM_MANAGER), None
    )
    primary = manager or role_objs[0]
    membership.role = primary
    membership.save(update_fields=["role", "updated_at"])
    membership.roles.set(role_objs)
    return membership


# Rôles que seul le propriétaire attribue ou retire : le gérant ne peut
# jamais nommer un propriétaire (ni un gérant ou un administrateur de ferme).
OWNER_GATED_ROLES = frozenset(
    {Role.SystemCode.OWNER, Role.SystemCode.FARM_MANAGER, Role.SystemCode.ADMIN}
)


def actor_role_codes(*, user, farm) -> set[str]:
    membership = get_active_membership(user=user, farm=farm)
    return membership_role_codes(membership) if membership else set()


def can_assign_role(actor_codes: set[str], code: str) -> bool:
    if Role.SystemCode.OWNER in actor_codes:
        return True
    return code not in OWNER_GATED_ROLES
