from django.core.management.base import BaseCommand

from apps.farms.models import Farm
from apps.permissions.services import ensure_default_permissions, provision_farm_roles


class Command(BaseCommand):
    help = "Seed permission catalog and provision system roles for every farm."

    def handle(self, *args, **options):
        ensure_default_permissions()
        count = 0
        for farm in Farm.objects.all():
            provision_farm_roles(farm)
            count += 1
        self.stdout.write(
            self.style.SUCCESS(
                f"RBAC OK — permissions cataloguées, {count} ferme(s) provisionnée(s)."
            )
        )
