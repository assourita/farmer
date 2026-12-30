from django.db import migrations

RETIRED = ("discovery", "basic", "standard", "premium", "custom")
PLANS = (
    ("monthly", "Mensuel", "MONTHLY", 15000, 7, 10, "Toutes les fonctions, payé chaque mois"),
    ("yearly", "Annuel", "YEARLY", 150000, 14, 20, "Toutes les fonctions, deux mois offerts"),
)


def forwards(apps, schema_editor):
    """Deux formules proposées ; les abonnements en cours gardent la leur."""
    Plan = apps.get_model("subscriptions", "SubscriptionPlan")
    Plan.objects.filter(code__in=RETIRED).update(is_active=False)
    for code, name, period, price, grace, order, description in PLANS:
        Plan.objects.get_or_create(
            code=code,
            defaults={
                "name": name,
                "billing_period": period,
                "price_xof": price,
                "grace_period_days": grace,
                "sort_order": order,
                "description": description,
            },
        )


class Migration(migrations.Migration):
    dependencies = [("subscriptions", "0002_subscriptionpayment_duration_days")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
