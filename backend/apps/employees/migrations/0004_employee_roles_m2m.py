# Generated manually for multi-role personnel fiches

import django.db.models.deletion
from django.db import migrations, models


def copy_primary_role_to_m2m(apps, schema_editor):
    Employee = apps.get_model("employees", "Employee")
    through = Employee.roles.through
    rows = []
    for emp in Employee.objects.exclude(role_id=None).iterator():
        rows.append(through(employee_id=emp.id, role_id=emp.role_id))
    if rows:
        through.objects.bulk_create(rows, ignore_conflicts=True)


class Migration(migrations.Migration):

    dependencies = [
        ("employees", "0003_payroll_attendance"),
        ("farm_permissions", "0002_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="employee",
            name="role",
            field=models.ForeignKey(
                blank=True,
                help_text="Rôle principal (rétrocompat). Préférer roles (M2M).",
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="employees",
                to="farm_permissions.role",
            ),
        ),
        migrations.AddField(
            model_name="employee",
            name="roles",
            field=models.ManyToManyField(
                blank=True,
                help_text="Rôles opérationnels cumulables sur la fiche personnel.",
                related_name="assigned_employees",
                to="farm_permissions.role",
            ),
        ),
        migrations.RunPython(copy_primary_role_to_m2m, migrations.RunPython.noop),
    ]
