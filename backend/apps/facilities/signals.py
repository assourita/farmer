from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.farms.models import Farm

from .models import PoultryType


@receiver(post_save, sender=Farm, dispatch_uid="poultry-types-on-farm-create")
def give_default_poultry_types(sender, instance, created, raw=False, **kwargs):
    """Une nouvelle ferme démarre avec les types d'enclos courants."""
    if created and not raw:
        PoultryType.create_defaults(instance)
