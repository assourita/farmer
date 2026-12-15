"""Create one demo user per system role on the active/default farm."""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.employees.models import Employee
from apps.farms.models import Farm, FarmMembership
from apps.permissions.models import Role
from apps.permissions.services import provision_farm_roles, set_membership_roles

# Rôles pour lesquels on crée aussi une fiche Employé liée au compte.
EMPLOYEE_PROFILE_ROLES = {
    Role.SystemCode.FARM_MANAGER: "Gérant",
    Role.SystemCode.LIVESTOCK_MANAGER: "Responsable d'élevage",
    Role.SystemCode.VET: "Vétérinaire",
    Role.SystemCode.STOREKEEPER: "Magasinier",
    Role.SystemCode.ACCOUNTANT: "Comptable",
    Role.SystemCode.SALES: "Commercial",
    Role.SystemCode.EMPLOYEE: "Ouvrier",
}

User = get_user_model()

# username, password, first_name, last_name, role_code
DEMO_USERS = (
    ("prop.ferme", "Ferme2026!", "Aïssata", "Diallo", Role.SystemCode.OWNER),
    ("admin.ferme", "Ferme2026!", "Moussa", "Konaté", Role.SystemCode.ADMIN),
    ("gerant.ferme", "Ferme2026!", "Ibrahim", "Traoré", Role.SystemCode.FARM_MANAGER),
    (
        "elevage.ferme",
        "Ferme2026!",
        "Fatoumata",
        "Keita",
        Role.SystemCode.LIVESTOCK_MANAGER,
    ),
    ("vet.ferme", "Ferme2026!", "Dr. Amadou", "Sangaré", Role.SystemCode.VET),
    ("magasin.ferme", "Ferme2026!", "Oumar", "Cissé", Role.SystemCode.STOREKEEPER),
    ("compta.ferme", "Ferme2026!", "Mariama", "Coulibaly", Role.SystemCode.ACCOUNTANT),
    ("commercial.ferme", "Ferme2026!", "Sekou", "Touré", Role.SystemCode.SALES),
    ("ouvrier.ferme", "Ferme2026!", "Boubacar", "Dembélé", Role.SystemCode.EMPLOYEE),
)


class Command(BaseCommand):
    help = (
        "Crée un utilisateur de démo par rôle (mot de passe Ferme2026!) "
        "et les rattache à la ferme."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--farm-slug",
            default="",
            help="Slug de la ferme cible (défaut: première ferme).",
        )

    def handle(self, *args, **options):
        slug = (options.get("farm_slug") or "").strip()
        if slug:
            farm = Farm.objects.filter(slug=slug).first()
            if farm is None:
                raise CommandError(f"Ferme introuvable: {slug}")
        else:
            farm = Farm.objects.order_by("created_at").first()
            if farm is None:
                raise CommandError(
                    "Aucune ferme. Créez d’abord une ferme (inscription / API)."
                )

        roles = provision_farm_roles(farm)
        self.stdout.write(f"Ferme: {farm.name} ({farm.slug})")
        created = 0
        updated = 0
        for username, password, first, last, role_code in DEMO_USERS:
            role = roles[role_code]
            user, was_created = User.objects.get_or_create(
                username=username,
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "email": f"{username}@ferme.local",
                },
            )
            user.first_name = first
            user.last_name = last
            user.email = f"{username}@ferme.local"
            user.set_password(password)
            user.is_active = True
            user.save()
            membership, m_created = FarmMembership.objects.update_or_create(
                farm=farm,
                user=user,
                defaults={"role": role, "is_active": True, "is_default": True},
            )
            set_membership_roles(membership=membership, role_objs=[role])
            FarmMembership.objects.filter(user=user).exclude(pk=membership.pk).update(
                is_default=False
            )
            job = EMPLOYEE_PROFILE_ROLES.get(role_code)
            if job:
                Employee.objects.update_or_create(
                    farm=farm,
                    user=user,
                    defaults={
                        "first_name": first,
                        "last_name": last,
                        "job_title": job,
                        "status": Employee.Status.ACTIVE,
                        "phone": "",
                    },
                )
            if was_created or m_created:
                created += 1
            else:
                updated += 1
            self.stdout.write(
                f"  {username:20} → {role.name:28}  (mdp: {password})"
            )

        # Super-admin plateforme (hors membership métier obligatoire).
        plat, plat_created = User.objects.get_or_create(
            username="platform.admin",
            defaults={
                "first_name": "Plateforme",
                "last_name": "Admin",
                "email": "platform.admin@ferme.local",
                "is_platform_admin": True,
                "is_staff": True,
            },
        )
        plat.first_name = "Plateforme"
        plat.last_name = "Admin"
        plat.email = "platform.admin@ferme.local"
        plat.is_platform_admin = True
        plat.is_staff = True
        plat.is_active = True
        plat.set_password("Ferme2026!")
        plat.save()
        self.stdout.write(
            f"  {'platform.admin':20} → Super-admin plateforme     "
            f"(mdp: Ferme2026!){' [créé]' if plat_created else ''}"
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"OK — {created} créé(s)/liés, {updated} mis à jour sur « {farm.name} »."
            )
        )
