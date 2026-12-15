from rest_framework.permissions import BasePermission


class IsPlatformAdmin(BasePermission):
    """SaaS platform administrator — not a farm manager."""

    message = "Réservé à l'administrateur de la plateforme SaaS."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and getattr(user, "is_platform_admin", False)
        )
