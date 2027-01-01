from django.apps import AppConfig


class FacilitiesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.facilities"
    label = "facilities"
    verbose_name = "Installations"

    def ready(self):
        from . import signals  # noqa: F401
