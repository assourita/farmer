"""Crée le plan d'élevage des lots actifs qui n'en ont pas encore (lots créés avant cette version)."""

from django.core.management.base import BaseCommand

from apps.batches.models import AnimalBatch
from apps.breeding.planning import generate_plan


class Command(BaseCommand):
    help = "Plan d'élevage pour les lots actifs sans plan."

    def handle(self, *args, **options):
        created = batches = 0
        for batch in AnimalBatch.objects.filter(status=AnimalBatch.Status.ACTIVE, planned_actions__isnull=True).select_related("species", "breed", "farm"):
            created += len(generate_plan(batch))
            batches += 1
        self.stdout.write(self.style.SUCCESS(f"{created} action(s) planifiée(s) sur {batches} lot(s)."))
