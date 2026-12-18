from django.apps import AppConfig


class BreedingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.breeding"
    verbose_name = "Plan d'élevage, prix de revient et Tabaski"

    def ready(self):
        from . import signals  # noqa: F401
