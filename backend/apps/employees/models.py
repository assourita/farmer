from decimal import Decimal

from django.conf import settings
from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class Employee(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Actif"
        ON_LEAVE = "ON_LEAVE", "En congé"
        SUSPENDED = "SUSPENDED", "Suspendu"
        TERMINATED = "TERMINATED", "Départ"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="employees"
    )
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=32, blank=True)
    address = models.CharField(max_length=255, blank=True)
    job_title = models.CharField(max_length=120, blank=True)
    hire_date = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE
    )
    remuneration_xof = models.DecimalField(
        max_digits=14,
        decimal_places=0,
        null=True,
        blank=True,
        help_text="Optionnel — paie avancée hors MVP.",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employee_profiles",
    )
    role = models.ForeignKey(
        "farm_permissions.Role",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employees",
        help_text="Rôle principal (rétrocompat). Préférer roles (M2M).",
    )
    roles = models.ManyToManyField(
        "farm_permissions.Role",
        blank=True,
        related_name="assigned_employees",
        help_text="Rôles opérationnels cumulables sur la fiche personnel.",
    )
    reports_to = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="direct_reports",
        help_text="Responsable d'équipe (hiérarchie opérationnelle).",
    )
    documents_note = models.TextField(
        blank=True, help_text="Références documents (pièces jointes plus tard)."
    )
    observations = models.TextField(blank=True)

    class Meta:
        ordering = ["last_name", "first_name"]
        indexes = [
            models.Index(fields=["farm", "status"]),
        ]

    def __str__(self) -> str:
        return f"{self.last_name} {self.first_name}"


class AttendanceRecord(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        PRESENT = "PRESENT", "Présent"
        ABSENT = "ABSENT", "Absent"
        HALF = "HALF", "Demi-journée"
        LEAVE = "LEAVE", "Congé / permission"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="attendance_records"
    )
    employee = models.ForeignKey(
        Employee, on_delete=models.CASCADE, related_name="attendance_records"
    )
    date = models.DateField()
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PRESENT
    )
    notes = models.CharField(max_length=255, blank=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="attendance_recorded",
    )

    class Meta:
        ordering = ["-date", "employee__last_name"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "employee", "date"],
                name="uniq_attendance_employee_day",
            ),
        ]
        indexes = [
            models.Index(fields=["farm", "date"]),
        ]

    def __str__(self) -> str:
        return f"{self.employee} — {self.date} ({self.status})"


class PayrollDisbursement(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        ADVANCE = "ADVANCE", "Avance"
        SALARY = "SALARY", "Salaire"

    class Status(models.TextChoices):
        PAID = "PAID", "Payé"
        CANCELLED = "CANCELLED", "Annulé"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="payroll_disbursements"
    )
    employee = models.ForeignKey(
        Employee, on_delete=models.PROTECT, related_name="payroll_disbursements"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices)
    gross_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    advances_deducted_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )
    net_xof = models.DecimalField(max_digits=14, decimal_places=0, default=Decimal("0"))
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)
    cash_account = models.ForeignKey(
        "treasury.CashAccount",
        on_delete=models.PROTECT,
        related_name="payroll_disbursements",
    )
    treasury_transaction = models.ForeignKey(
        "treasury.FinancialTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payroll_disbursements",
    )
    paid_at = models.DateTimeField()
    notes = models.TextField(blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PAID
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payroll_created",
    )
    # Avances soldées par un salaire
    settled_by = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="settled_advances",
    )
    settled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-paid_at"]
        indexes = [
            models.Index(fields=["farm", "kind", "status"]),
            models.Index(fields=["farm", "employee"]),
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.employee} — {self.net_xof} XOF"
