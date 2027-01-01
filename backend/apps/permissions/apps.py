from django.apps import AppConfig


class PermissionsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.permissions"
    label = "farm_permissions"
    verbose_name = "Rôles et permissions"

    def ready(self):
        from django.db.models.signals import m2m_changed, post_delete, post_save

        from apps.farms.models import FarmMembership
        from apps.permissions.models import Role
        from apps.permissions.services import forget_memberships

        for model in (FarmMembership, Role):
            for signal in (post_save, post_delete):
                signal.connect(forget_memberships, sender=model)
        for through in (FarmMembership.roles.through, Role.permissions.through):
            m2m_changed.connect(forget_memberships, sender=through)
