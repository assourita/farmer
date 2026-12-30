"""Fermes existantes : le propriétaire approuve, le gérant prépare, le coursier livre."""

from django.db import migrations, models

NEW_PERMISSIONS = (
    ("missions.view", "Voir les livraisons des coursiers", "commercial"),
    ("missions.manage", "Confier et clôturer les livraisons", "commercial"),
    ("missions.self", "Effectuer ses propres livraisons", "commercial"),
    ("journal.view", "Voir le journal de la ferme", "pilotage"),
    ("journal.record", "Saisir et valider les rapports journaliers", "pilotage"),
    ("subscription.manage", "Gérer l'abonnement de la ferme", "admin"),
)
ADDED = {
    "OWNER": (
        "purchases.approve",
        "finance.approve",
        "missions.view",
        "journal.view",
        "subscription.manage",
    ),
    "FARM_MANAGER": (
        "missions.view",
        "missions.manage",
        "journal.view",
        "journal.record",
    ),
}
# L'approbation et les paramètres passent du gérant au propriétaire.
REMOVED_FROM_MANAGER = ("purchases.approve", "finance.approve", "farm.settings")


def forwards(apps, schema_editor):
    Role = apps.get_model("farm_permissions", "Role")
    Permission = apps.get_model("farm_permissions", "Permission")
    if not Role.objects.filter(is_system=True).exists():
        return  # base neuve : provision_farm_roles s'en charge
    for code, name, category in NEW_PERMISSIONS:
        Permission.objects.get_or_create(
            code=code, defaults={"name": name, "category": category}
        )
    for role_code, codes in ADDED.items():
        perms = list(Permission.objects.filter(code__in=codes))
        for role in Role.objects.filter(code=role_code, is_system=True):
            role.permissions.add(*perms)
    removed = list(Permission.objects.filter(code__in=REMOVED_FROM_MANAGER))
    for role in Role.objects.filter(code="FARM_MANAGER", is_system=True):
        role.permissions.remove(*removed)
    Role.objects.exclude(code="OWNER").update(can_approve_financial=False)
    Role.objects.filter(code="OWNER").update(can_approve_financial=True)

    deliver = Permission.objects.get(code="missions.self")
    farms = Role.objects.filter(farm__isnull=False, is_system=True)
    for farm_id in set(farms.values_list("farm_id", flat=True)):
        role, _ = Role.objects.get_or_create(
            farm_id=farm_id,
            code="COURIER",
            defaults={"name": "Coursier", "is_system": True},
        )
        role.permissions.set([deliver])


class Migration(migrations.Migration):
    dependencies = [("farm_permissions", "0004_two_roles_milk")]
    operations = [
        migrations.AlterField(
            model_name="role",
            name="can_approve_financial",
            field=models.BooleanField(
                default=False,
                help_text="Seul le propriétaire doit avoir True. Règle métier non contournable.",
            ),
        ),
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
