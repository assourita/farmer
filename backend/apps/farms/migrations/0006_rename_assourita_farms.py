"""Renomme les fermes qui portent exactement l'ancien nom « Assourita »."""

from django.db import migrations

RENAMES = {
    "Ferme Familiale Assourita": "Ferme Familiale Diallo",
    "Ferme Démo Assourita": "Ferme Démo Diallo",
}


def forwards(apps, schema_editor):
    Farm = apps.get_model("farms", "Farm")
    for old, new in RENAMES.items():
        Farm.objects.filter(name=old).update(name=new)


def backwards(apps, schema_editor):
    Farm = apps.get_model("farms", "Farm")
    for old, new in RENAMES.items():
        Farm.objects.filter(name=new).update(name=old)


class Migration(migrations.Migration):
    dependencies = [("farms", "0005_aviculture_complete")]
    operations = [migrations.RunPython(forwards, backwards)]
