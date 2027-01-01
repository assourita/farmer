from django.db import migrations

DEFAULTS = (("Jeunes poulets", False), ("Pondeuses", True), ("Poulets de chair", False))


def give_types(apps, schema_editor):
    """Types de départ pour les fermes existantes ; un poulailler qui a déjà donné
    des œufs est rangé dans « Pondeuses », les autres restent à préciser."""
    Farm = apps.get_model("farms", "Farm")
    PoultryType = apps.get_model("facilities", "PoultryType")
    Building = apps.get_model("facilities", "Building")
    EggCollection = apps.get_model("eggs", "EggCollection")
    for farm in Farm.objects.all():
        for i, (name, lays) in enumerate(DEFAULTS, start=1):
            PoultryType.objects.create(farm=farm, name=name, lays_eggs=lays, position=i)
        rows = EggCollection.objects.filter(farm=farm)
        laying = set(rows.values_list("building_id", flat=True)) | set(
            rows.values_list("batch__building_id", flat=True)
        )
        Building.objects.filter(
            farm=farm, building_type="POULTRY_HOUSE", id__in=laying - {None}
        ).update(poultry_type=PoultryType.objects.get(farm=farm, name="Pondeuses"))


class Migration(migrations.Migration):

    dependencies = [
        ("facilities", "0002_poultry_types"),
        ("batches", "0003_batch_building"),
        ("eggs", "0003_feed_consumption_costs"),
    ]

    operations = [
        migrations.RunPython(give_types, migrations.RunPython.noop, elidable=True),
    ]
