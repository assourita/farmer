"""Charge une ferme démo complète (rôles, stocks, animaux, tâches…)."""

from django.core.management.base import BaseCommand

from apps.farms.demo_seed import DEMO_FARM_SLUG, DEMO_PASSWORD, seed_demo_platform


class Command(BaseCommand):
    help = (
        "Crée la ferme démo « ferme-demo » avec données métier et "
        f"un compte par rôle (mdp {DEMO_PASSWORD})."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Supprime puis recrée la ferme démo.",
        )

    def handle(self, *args, **options):
        data = seed_demo_platform(reset=bool(options.get("reset")))
        farm = data["farm"]
        self.stdout.write(self.style.SUCCESS(f"Ferme: {farm.name} ({farm.slug})"))
        self.stdout.write(f"Slug: {DEMO_FARM_SLUG}")
        self.stdout.write(f"Mot de passe commun: {DEMO_PASSWORD}")
        for code, user in data["users"].items():
            self.stdout.write(f"  {user.username:20} → {code}")
        self.stdout.write(f"  {'platform.admin':20} → PLATFORM_ADMIN")
        self.stdout.write(
            self.style.SUCCESS(
                f"OK — animaux={farm.animals.count()} lots={farm.animal_batches.count()} "
                f"stocks={farm.inventory_items.count()} tâches={farm.tasks.count()}"
            )
        )
