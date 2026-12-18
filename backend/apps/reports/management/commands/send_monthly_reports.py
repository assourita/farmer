from django.core.management.base import BaseCommand

from apps.farms.models import Farm
from apps.reports.monthly import send_monthly_report


class Command(BaseCommand):
    help = "Envoie le rapport mensuel PDF aux propriétaires (à planifier le 1er du mois)."

    def add_arguments(self, parser):
        parser.add_argument("--month", help="AAAA-MM (défaut : mois précédent)")

    def handle(self, *args, month=None, **options):
        for farm in Farm.objects.filter(status=Farm.Status.ACTIVE):
            r = send_monthly_report(farm, month=month)
            self.stdout.write(f"{farm.name} : {r['month']} — {r['emails']} courriel(s), {r['messages']} message(s).")
