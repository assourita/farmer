"""API helpers for farm-scoped resources."""

from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.permissions.services import user_has_farm_access


def get_request_farm(request):
    farm = getattr(request, "active_farm", None)
    farm = farm if farm else None
    if farm is None:
        raise NotFound("Aucune ferme active. Envoyez le header X-Farm-Id.")
    if not user_has_farm_access(user=request.user, farm=farm):
        raise PermissionDenied("Accès refusé à cette ferme.")
    return farm


class FarmQuerysetMixin:
    """Filter queryset by the authenticated user's active farm."""

    farm_field = "farm"

    def get_farm(self):
        return get_request_farm(self.request)

    def get_queryset(self):
        qs = super().get_queryset()
        farm = self.get_farm()
        return qs.filter(**{self.farm_field: farm})

    def perform_create(self, serializer):
        farm = self.get_farm()
        serializer.save(**{self.farm_field: farm})


def assert_same_farm(*objects, farm):
    for obj in objects:
        if obj is None:
            continue
        obj_farm_id = getattr(obj, "farm_id", None)
        if obj_farm_id is not None and obj_farm_id != farm.id:
            raise ValidationError("Les objets doivent appartenir à la même ferme.")
