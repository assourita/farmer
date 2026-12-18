from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.batches.models import AnimalBatch


@receiver(post_save, sender=AnimalBatch, dispatch_uid="breeding-plan-on-batch-create")
def plan_new_batch(sender, instance, created, raw=False, **kwargs):
    """Chaque nouveau lot reçoit son plan : vaccins, pesées, date de réforme."""
    if not created or raw:
        return
    from .planning import generate_plan

    generate_plan(instance)
