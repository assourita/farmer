from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from apps.common.backups import restore_backup


class Command(BaseCommand):
    help = "Remplace TOUTE la base par une archive de backup_database."

    def add_arguments(self, parser):
        parser.add_argument("archive")
        parser.add_argument(
            "--yes", action="store_true", help="Confirme l'effacement de la base actuelle."
        )

    def handle(self, *args, archive, yes, **options):
        path = Path(archive)
        if not path.exists():
            raise CommandError(f"Archive introuvable : {path}")
        if not yes:
            raise CommandError("Ajoutez --yes : la base actuelle sera effacée.")
        count = restore_backup(path)
        self.stdout.write(self.style.SUCCESS(f"{count} enregistrements restaurés."))
