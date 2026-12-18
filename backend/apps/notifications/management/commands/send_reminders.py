from django.core.management.base import BaseCommand

from apps.farms.models import Farm
from apps.notifications.backends import is_live
from apps.notifications.reminders import send_receivable_reminders, send_vaccine_alerts


class Command(BaseCommand):
    help = "Relances de créances échues et alertes de vaccination (à planifier chaque matin)."

    def handle(self, *args, **options):
        if not is_live():
            self.stdout.write("MESSAGING_BACKEND=console : messages écrits dans le journal uniquement.")
        for farm in Farm.objects.filter(status=Farm.Status.ACTIVE):
            r = send_receivable_reminders(farm)
            v = send_vaccine_alerts(farm)
            self.stdout.write(
                f"{farm.name} : {len(r['sent'])} relance(s), {len(v['sent'])} alerte(s) vaccins,"
                f" {len(r['failed']) + len(v['failed'])} échec(s)."
            )
