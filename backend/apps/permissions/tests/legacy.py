"""Anciens rôles encore présents dans les bases existantes."""

from apps.permissions.models import Role
from apps.permissions.services import ensure_default_permissions, provision_farm_roles


def provision_all_roles(farm) -> dict:
    """Rôles en service + anciens rôles, avec toutes les permissions du catalogue.

    Donner toutes les permissions aux anciens rôles prouve que c'est le code du
    rôle qui ferme l'accès, et non une permission oubliée.
    """
    roles = provision_farm_roles(farm)
    permissions = list(ensure_default_permissions().values())
    for code, name in Role.SystemCode.choices:
        if code not in roles:
            role = Role.objects.create(farm=farm, code=code, name=name, is_system=True)
            role.permissions.set(permissions)
            roles[code] = role
    return roles
