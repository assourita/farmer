"""DRF permission class for farm-scoped permission codes."""

from rest_framework.permissions import BasePermission, SAFE_METHODS

from apps.common.api import get_request_farm
from apps.permissions.services import user_has_any_permission, user_has_permission


class HasFarmPermission(BasePermission):
    """
    Check request.user against permission codes on the active farm.

    Options on the view:
    - required_permissions: all codes required (AND)
    - required_any_permissions: any code (OR)
    - permission_map: {"GET": ("animals.view",), "POST": ("animals.create",), ...}
    """

    message = "Permission insuffisante pour cette action."
    suspended_message = (
        "L'abonnement de la ferme est suspendu : la consultation reste ouverte, "
        "les saisies reprendront après le renouvellement."
    )

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        try:
            farm = get_request_farm(request)
        except Exception:  # noqa: BLE001
            return False

        if (
            request.method not in SAFE_METHODS
            and farm.status == "SUSPENDED"
            and not getattr(view, "allow_when_suspended", False)
        ):
            self.message = self.suspended_message
            return False

        perm_map = getattr(view, "permission_map", None)
        if perm_map:
            codes = perm_map.get(request.method) or perm_map.get(
                "SAFE" if request.method in SAFE_METHODS else "WRITE"
            )
            if not codes:
                return True
            return user_has_any_permission(
                user=request.user, farm=farm, codes=tuple(codes)
            )

        any_codes = getattr(view, "required_any_permissions", None)
        all_codes = getattr(view, "required_permissions", None)
        if not any_codes and not all_codes:
            return True
        if any_codes:
            return user_has_any_permission(
                user=request.user, farm=farm, codes=tuple(any_codes)
            )
        return all(
            user_has_permission(user=request.user, farm=farm, code=code)
            for code in all_codes
        )
