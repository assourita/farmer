"""Resolve the active farm from membership — never trust client farm_id alone."""

from django.utils.functional import SimpleLazyObject

from apps.farms.models import Farm


def _resolve_active_farm(request):
    user = getattr(request, "user", None)
    if user is None or not user.is_authenticated:
        return None

    header_name = "HTTP_X_FARM_ID"
    raw_farm_id = request.META.get(header_name)
    from apps.permissions.services import accessible_memberships

    memberships = accessible_memberships(user).select_related(
        "farm", "role"
    )

    if raw_farm_id:
        membership = memberships.filter(farm_id=raw_farm_id).first()
        if membership is None:
            return None
        # Archived farms are never selectable. Suspended SaaS tenants remain
        # resolvable so the client can show access status; LIFETIME is never
        # blocked by subscription suspension flags.
        if membership.farm.status == Farm.Status.ARCHIVED:
            return None
        return membership.farm

    default = memberships.filter(is_default=True).first()
    if default:
        return default.farm
    first = memberships.first()
    return first.farm if first else None


class ActiveFarmMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.active_farm = SimpleLazyObject(lambda: _resolve_active_farm(request))
        from apps.permissions.services import membership_cache

        with membership_cache():
            return self.get_response(request)
