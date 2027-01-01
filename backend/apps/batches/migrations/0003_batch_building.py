import django.db.models.deletion
from django.db import migrations, models


def _norm(value):
    return "".join(ch for ch in (value or "").lower() if ch.isalnum())


def place_poultry(apps, schema_editor):
    """Rattache les lots de volailles déjà saisis au bâtiment qu'ils désignent."""
    Batch = apps.get_model("batches", "AnimalBatch")
    Building = apps.get_model("facilities", "Building")
    EggCollection = apps.get_model("eggs", "EggCollection")
    for batch in Batch.objects.filter(species__code="POULTRY", building__isnull=True):
        key = _norm(batch.enclosure_label)
        found = None
        if key:
            for building in Building.objects.filter(farm_id=batch.farm_id):
                if key in (_norm(building.code), _norm(building.name)):
                    found = building.id
                    break
        if found is None:
            last = (
                EggCollection.objects.filter(batch=batch, building__isnull=False)
                .order_by("-collected_at", "-created_at")
                .first()
            )
            found = last.building_id if last else None
        if found:
            Batch.objects.filter(pk=batch.pk).update(building_id=found)


class Migration(migrations.Migration):

    dependencies = [
        ("batches", "0002_initial"),
        ("facilities", "0001_initial"),
        ("eggs", "0003_feed_consumption_costs"),
    ]

    operations = [
        migrations.AddField(
            model_name="animalbatch",
            name="building",
            field=models.ForeignKey(
                blank=True,
                help_text="Un lot de volailles se repère par son bâtiment.",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="batches",
                to="facilities.building",
            ),
        ),
        migrations.RunPython(place_poultry, migrations.RunPython.noop, elidable=True),
    ]
