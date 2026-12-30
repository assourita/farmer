"""Fermes existantes : droits lait et saisie de terrain pour le gérant et le propriétaire.

Les comptes et les rôles des anciens espaces ne sont ni modifiés ni supprimés :
ils n'ouvrent simplement plus l'application (voir permissions/services.py).
"""

from django.db import migrations

NEW_PERMISSIONS = (
    ("milk.view", "Voir les traites", "elevage"),
    ("milk.record", "Enregistrer une traite", "elevage"),
)
ADDED = {
    "OWNER": ("milk.view",),
    "FARM_MANAGER": ("milk.view", "milk.record", "eggs.record", "tasks.self"),
}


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


class Migration(migrations.Migration):
    dependencies = [("farm_permissions", "0003_owner_admin_permissions")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
