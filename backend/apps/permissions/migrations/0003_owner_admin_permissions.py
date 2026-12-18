"""Donne au propriétaire les fonctions d'administration de sa ferme (fermes existantes)."""

from django.db import migrations

ADDED = ("employees.manage", "species.manage", "catalog.manage")


def forwards(apps, schema_editor):
    Role = apps.get_model("farm_permissions", "Role")
    Permission = apps.get_model("farm_permissions", "Permission")
    perms = list(Permission.objects.filter(code__in=ADDED))
    if not perms:
        return  # base neuve : provision_farm_roles s'en charge
    for role in Role.objects.filter(code="OWNER", is_system=True):
        role.permissions.add(*perms)


class Migration(migrations.Migration):
    dependencies = [("farm_permissions", "0002_initial")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
