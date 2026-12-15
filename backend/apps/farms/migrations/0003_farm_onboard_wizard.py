# Generated manually for farm onboard wizard

import secrets
import uuid

import django.db.models.deletion
from django.db import migrations, models


def generate_farm_code():
    return f"FM-{secrets.token_hex(3).upper()}"


def backfill_farm_codes(apps, schema_editor):
    Farm = apps.get_model("farms", "Farm")
    used = set(Farm.objects.exclude(code="").values_list("code", flat=True))
    for farm in Farm.objects.all():
        if farm.code:
            continue
        for _ in range(30):
            code = generate_farm_code()
            if code not in used:
                farm.code = code
                used.add(code)
                farm.save(update_fields=["code"])
                break
        else:
            farm.code = f"FM-{uuid.uuid4().hex[:8].upper()}"
            farm.save(update_fields=["code"])


def create_default_settings(apps, schema_editor):
    Farm = apps.get_model("farms", "Farm")
    FarmSettings = apps.get_model("farms", "FarmSettings")
    for farm in Farm.objects.all():
        FarmSettings.objects.get_or_create(
            farm=farm,
            defaults={
                "currency": "XOF",
                "language": "fr",
                "country": "ML",
                "timezone": "Africa/Bamako",
                "date_format": "DD/MM/YYYY",
                "payment_methods": ["CASH", "MOBILE_MONEY", "BANK", "CHECK"],
                "invoice_numbering_auto": True,
                "quote_numbering_auto": True,
            },
        )


class Migration(migrations.Migration):

    dependencies = [
        ("farms", "0002_official_rules_v1"),
    ]

    operations = [
        migrations.AddField(
            model_name="farm",
            name="code",
            field=models.CharField(blank=True, default="", max_length=32),
        ),
        migrations.AddField(
            model_name="farm",
            name="exploitation_type",
            field=models.CharField(
                choices=[
                    ("CATTLE", "Élevage bovin"),
                    ("SHEEP", "Élevage ovin"),
                    ("GOAT", "Élevage caprin"),
                    ("POULTRY", "Aviculture"),
                    ("MIXED", "Exploitation mixte"),
                    ("OTHER", "Autre"),
                ],
                default="MIXED",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="farm",
            name="founded_at",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="farm",
            name="country",
            field=models.CharField(default="ML", max_length=2),
        ),
        migrations.AddField(
            model_name="farm",
            name="cercle",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="farm",
            name="commune",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="farm",
            name="locality",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="farm",
            name="area_value",
            field=models.DecimalField(
                blank=True, decimal_places=2, max_digits=12, null=True
            ),
        ),
        migrations.AddField(
            model_name="farm",
            name="area_unit",
            field=models.CharField(
                blank=True,
                choices=[("HA", "Hectare"), ("M2", "m²")],
                default="HA",
                max_length=4,
            ),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_full_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_phone",
            field=models.CharField(blank=True, max_length=32),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_phone_secondary",
            field=models.CharField(blank=True, max_length=32),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_email",
            field=models.EmailField(blank=True, max_length=254),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_address",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="farm",
            name="owner_kind",
            field=models.CharField(
                choices=[
                    ("INDIVIDUAL", "Individuel"),
                    ("COMPANY", "Entreprise"),
                ],
                default="INDIVIDUAL",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="farm",
            name="company_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="farm",
            name="legal_rep_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="farm",
            name="registration_number",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="farm",
            name="tax_id",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="farm",
            name="species",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="farm",
            name="approx_animals",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="farm",
            name="buildings_total",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="farm",
            name="buildings_livestock",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="farm",
            name="workers_count",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="farm",
            name="activities_primary",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="farm",
            name="activities_secondary",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.RunPython(backfill_farm_codes, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="farm",
            name="code",
            field=models.CharField(max_length=32, unique=True),
        ),
        migrations.CreateModel(
            name="FarmSettings",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("currency", models.CharField(default="XOF", max_length=8)),
                ("language", models.CharField(default="fr", max_length=8)),
                ("country", models.CharField(default="ML", max_length=2)),
                (
                    "timezone",
                    models.CharField(default="Africa/Bamako", max_length=64),
                ),
                (
                    "date_format",
                    models.CharField(default="DD/MM/YYYY", max_length=32),
                ),
                (
                    "payment_methods",
                    models.JSONField(
                        blank=True,
                        default=list,
                        help_text="Ex. CASH, MOBILE_MONEY, BANK, CHECK",
                    ),
                ),
                ("invoice_numbering_auto", models.BooleanField(default=True)),
                ("quote_numbering_auto", models.BooleanField(default=True)),
                (
                    "farm",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="settings",
                        to="farms.farm",
                    ),
                ),
            ],
            options={
                "abstract": False,
            },
        ),
        migrations.RunPython(create_default_settings, migrations.RunPython.noop),
    ]
