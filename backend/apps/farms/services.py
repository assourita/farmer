"""Farm provisioning helpers."""

from apps.permissions.models import Role
from apps.permissions.services import (
    provision_farm_roles as _provision_farm_roles,
    set_membership_roles,
)

from .models import FarmMembership

# Re-export for existing imports.
provision_farm_roles = _provision_farm_roles


def add_owner_as_manager(*, farm, user) -> FarmMembership:
    """
    Créateur de ferme = propriétaire + gérant (cumul sur un seul compte).

    - OWNER : vision, contrôle, nomination des rôles (sans approbation finance).
    - FARM_MANAGER : direction opérationnelle et seule autorité d’approbation
      financière.
    """
    roles = provision_farm_roles(farm)
    owner_role = roles[Role.SystemCode.OWNER]
    manager_role = roles[Role.SystemCode.FARM_MANAGER]
    membership, _ = FarmMembership.objects.update_or_create(
        farm=farm,
        user=user,
        defaults={
            "role": manager_role,
            "is_active": True,
            "is_default": True,
        },
    )
    set_membership_roles(
        membership=membership, role_objs=[owner_role, manager_role]
    )
    FarmMembership.objects.filter(user=user).exclude(pk=membership.pk).update(
        is_default=False
    )
    return membership
