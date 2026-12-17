import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Platform user. Farm membership is handled via FarmMembership."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    phone = models.CharField(max_length=32, blank=True)
    is_platform_admin = models.BooleanField(
        default=False,
        help_text="Administrateur SaaS de la plateforme (pas gérant de ferme).",
    )
    must_change_password = models.BooleanField(
        default=False,
        help_text="Mot de passe provisoire : à remplacer à la prochaine connexion.",
    )

    class Meta:
        ordering = ["username"]

    def __str__(self) -> str:
        return self.get_username()
