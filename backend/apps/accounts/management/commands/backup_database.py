from django.core.management.base import BaseCommand

from apps.common.backups import create_backup, prune_backups, verify_backup


class Command(BaseCommand):
    help = "Sauvegarde la base (JSON compressé) et garde les N dernières archives."

    def add_arguments(self, parser):
        parser.add_argument("--keep", type=int, default=14)

    def handle(self, *args, keep, **options):
        path = create_backup()
        info = verify_backup(path)
        removed = prune_backups(keep=keep)
        self.stdout.write(
            self.style.SUCCESS(
                f"Sauvegarde {path.name} : {info['objects']} enregistrements"
                f" ({len(removed)} ancienne(s) supprimée(s))."
            )
        )
