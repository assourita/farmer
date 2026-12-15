"""Seed default plans and the family farm LIFETIME license."""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.subscriptions.services import bootstrap_family_farm, ensure_default_plans

User = get_user_model()


class Command(BaseCommand):
    help = (
        "Crée les formules SaaS configurables et initialise la ferme familiale "
        "avec une licence LIFETIME."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--owner",
            type=str,
            default="gerant_familial",
            help="Username du gérant (créé s'il n'existe pas).",
        )
        parser.add_argument(
            "--password",
            type=str,
            default="ChangeMe123!",
            help="Mot de passe si le gérant est créé.",
        )
        parser.add_argument(
            "--farm-name",
            type=str,
            default="Ferme Familiale Assourita",
        )
        parser.add_argument(
            "--platform-admin",
            type=str,
            default="",
            help="Username à promouvoir administrateur SaaS (optionnel).",
        )

    def handle(self, *args, **options):
        plans = ensure_default_plans()
        self.stdout.write(self.style.SUCCESS(f"{len(plans)} formules prêtes."))

        owner, created = User.objects.get_or_create(
            username=options["owner"],
            defaults={
                "email": f"{options['owner']}@farm-manager.local",
                "first_name": "Gérant",
                "last_name": "Familial",
            },
        )
        if created:
            owner.set_password(options["password"])
            owner.save()
            self.stdout.write(f"Utilisateur créé : {owner.username}")
        else:
            self.stdout.write(f"Utilisateur existant : {owner.username}")

        farm, license_obj = bootstrap_family_farm(
            owner=owner,
            farm_name=options["farm_name"],
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Ferme « {farm.name} » — licence {license_obj.license_type} "
                f"({license_obj.status}), expires={license_obj.ends_at}"
            )
        )

        platform_admin_username = options["platform_admin"]
        if platform_admin_username:
            try:
                admin_user = User.objects.get(username=platform_admin_username)
            except User.DoesNotExist as exc:
                raise CommandError(
                    f"Utilisateur {platform_admin_username} introuvable."
                ) from exc
            admin_user.is_platform_admin = True
            admin_user.is_staff = True
            admin_user.save(update_fields=["is_platform_admin", "is_staff"])
            self.stdout.write(
                self.style.SUCCESS(
                    f"Administrateur SaaS : {admin_user.username}"
                )
            )
