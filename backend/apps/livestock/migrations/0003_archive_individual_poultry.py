from django.db import migrations


def archive_poultry(apps, schema_editor):
    """Les volailles se suivent par lot : leurs fiches individuelles sont archivées.

    Rien n'est supprimé : l'historique de santé reste attaché à la fiche, et
    l'effectif des lots ne change pas.
    """
    apps.get_model("livestock", "Animal").objects.filter(
        species__code="POULTRY", is_archived=False
    ).update(is_archived=True)


class Migration(migrations.Migration):

    dependencies = [
        ("livestock", "0002_initial"),
        ("species", "0001_initial"),
    ]

    operations = [migrations.RunPython(archive_poultry, migrations.RunPython.noop)]
