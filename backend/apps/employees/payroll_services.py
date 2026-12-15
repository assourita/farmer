"""Présences et décaissements paie (avances / salaires FCFA)."""

from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.audit.services import log_action
from apps.permissions.services import user_can_approve_financial
from apps.treasury.models import CashAccount, FinancialTransaction
from apps.treasury.services import apply_account_movement

from .models import AttendanceRecord, Employee, PayrollDisbursement


def open_advances_qs(*, farm, employee: Employee):
    return PayrollDisbursement.objects.filter(
        farm=farm,
        employee=employee,
        kind=PayrollDisbursement.Kind.ADVANCE,
        status=PayrollDisbursement.Status.PAID,
        settled_by__isnull=True,
    ).order_by("paid_at")


def open_advances_total(*, farm, employee: Employee) -> Decimal:
    total = open_advances_qs(farm=farm, employee=employee).aggregate(
        s=Sum("net_xof")
    )["s"]
    return Decimal(total or 0)


@transaction.atomic
def record_attendance(
    *,
    farm,
    employee: Employee,
    date,
    status: str,
    notes: str = "",
    user=None,
) -> AttendanceRecord:
    if employee.farm_id != farm.id:
        raise ValidationError("Employé hors ferme.")
    if status not in AttendanceRecord.Status.values:
        raise ValidationError({"status": "Statut de présence invalide."})

    record, created = AttendanceRecord.objects.update_or_create(
        farm=farm,
        employee=employee,
        date=date,
        defaults={
            "status": status,
            "notes": notes or "",
            "recorded_by": user,
        },
    )
    log_action(
        user=user,
        farm=farm,
        action="UPSERT" if not created else "CREATE",
        entity_type="AttendanceRecord",
        entity_id=str(record.id),
        new_value={
            "employee": str(employee.id),
            "date": str(date),
            "status": status,
        },
    )
    return record


def _require_manager_pay(*, user, farm):
    if not user_can_approve_financial(user=user, farm=farm):
        raise PermissionDenied(
            "Seul le gérant peut décaisser une avance ou un salaire."
        )


def _resolve_account(*, farm, cash_account: CashAccount) -> CashAccount:
    if cash_account.farm_id != farm.id:
        raise ValidationError("Compte de trésorerie hors ferme.")
    if not cash_account.is_active:
        raise ValidationError("Compte de trésorerie inactif.")
    return CashAccount.objects.select_for_update().get(pk=cash_account.pk)


@transaction.atomic
def pay_advance(
    *,
    farm,
    employee: Employee,
    amount_xof: Decimal,
    cash_account: CashAccount,
    user,
    paid_at=None,
    notes: str = "",
) -> PayrollDisbursement:
    _require_manager_pay(user=user, farm=farm)
    if employee.farm_id != farm.id:
        raise ValidationError("Employé hors ferme.")
    amount = abs(Decimal(amount_xof))
    if amount <= 0:
        raise ValidationError({"amount_xof": "Montant invalide."})

    account = _resolve_account(farm=farm, cash_account=cash_account)
    when = paid_at or timezone.now()
    try:
        tx = apply_account_movement(
            farm=farm,
            account=account,
            tx_type=FinancialTransaction.TxType.OUT,
            amount_xof=amount,
            occurred_at=when,
            category="ADVANCE",
            reference=f"Avance {employee}",
            notes=notes or "",
            user=user,
        )
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc

    disbursement = PayrollDisbursement.objects.create(
        farm=farm,
        employee=employee,
        kind=PayrollDisbursement.Kind.ADVANCE,
        gross_xof=amount,
        advances_deducted_xof=Decimal("0"),
        net_xof=amount,
        cash_account=account,
        treasury_transaction=tx,
        paid_at=when,
        notes=notes or "",
        status=PayrollDisbursement.Status.PAID,
        created_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="PAY_ADVANCE",
        entity_type="PayrollDisbursement",
        entity_id=str(disbursement.id),
        new_value={"amount": str(amount), "employee": str(employee.id)},
    )
    return disbursement


@transaction.atomic
def pay_salary(
    *,
    farm,
    employee: Employee,
    cash_account: CashAccount,
    user,
    period_start,
    period_end,
    gross_xof: Decimal | None = None,
    paid_at=None,
    notes: str = "",
) -> PayrollDisbursement:
    _require_manager_pay(user=user, farm=farm)
    if employee.farm_id != farm.id:
        raise ValidationError("Employé hors ferme.")
    if period_end < period_start:
        raise ValidationError("Période invalide.")

    if gross_xof is None:
        if employee.remuneration_xof is None:
            raise ValidationError(
                {
                    "gross_xof": "Indiquez un montant ou renseignez la rémunération "
                    "sur la fiche employé."
                }
            )
        gross = abs(Decimal(employee.remuneration_xof))
    else:
        gross = abs(Decimal(gross_xof))
    if gross < 0:
        raise ValidationError({"gross_xof": "Montant invalide."})

    advances = list(open_advances_qs(farm=farm, employee=employee))
    advances_total = sum((a.net_xof for a in advances), Decimal("0"))
    net = gross - advances_total
    if net < 0:
        net = Decimal("0")

    account = _resolve_account(farm=farm, cash_account=cash_account)
    when = paid_at or timezone.now()

    tx = None
    if net > 0:
        try:
            tx = apply_account_movement(
                farm=farm,
                account=account,
                tx_type=FinancialTransaction.TxType.OUT,
                amount_xof=net,
                occurred_at=when,
                category="SALARY",
                reference=f"Salaire {employee} {period_start}→{period_end}",
                notes=notes or "",
                user=user,
            )
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

    salary = PayrollDisbursement.objects.create(
        farm=farm,
        employee=employee,
        kind=PayrollDisbursement.Kind.SALARY,
        gross_xof=gross,
        advances_deducted_xof=advances_total,
        net_xof=net,
        period_start=period_start,
        period_end=period_end,
        cash_account=account,
        treasury_transaction=tx,
        paid_at=when,
        notes=notes or "",
        status=PayrollDisbursement.Status.PAID,
        created_by=user,
    )
    if advances:
        open_advances_qs(farm=farm, employee=employee).update(
            settled_by=salary, settled_at=when
        )

    log_action(
        user=user,
        farm=farm,
        action="PAY_SALARY",
        entity_type="PayrollDisbursement",
        entity_id=str(salary.id),
        new_value={
            "gross": str(gross),
            "advances_deducted": str(advances_total),
            "net": str(net),
            "employee": str(employee.id),
        },
    )
    return salary
