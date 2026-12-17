from django.core.management.base import BaseCommand

from apps.accounts.bootstrap import prepare_database


class Command(BaseCommand):
    help = "Migre la base, gère les comptes démo et crée l'administrateur plateforme."

    def handle(self, *args, **options):
        prepare_database(log=self.stdout.write)
