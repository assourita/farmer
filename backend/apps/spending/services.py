"""Dépenses préparées par le gérant, payées seulement après accord du propriétaire."""

from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.permissions.models import Role
from apps.permissions.services import user_can_approve_financial
from apps.support.alerts import alert_role, alert_user
from apps.treasury.models import FinancialTransaction
from apps.treasury.services import apply_account_movement

from .models import SpendingRequest


def _fcfa(amount) -> str:
    return f"{int(amount):,} FCFA".replace(",", " ")


def prepare_spending(*, farm, user, amount_xof, cash_account, **fields) -> SpendingRequest:
    amount = Decimal(amount_xof)
    if amount <= 0:
        raise ValueError("Montant invalide.")
    if cash_account.farm_id != farm.id:
        raise ValueError("Compte de trésorerie hors ferme.")
    row = SpendingRequest.objects.create(
        farm=farm,
        requested_by=user,
        amount_xof=amount,
        cash_account=cash_account,
        **fields,
    )
    log_action(
        user=user,
        farm=farm,
        action="SUBMIT",
        entity_type="SpendingRequest",
        entity_id=str(row.id),
        new_value={"kind": row.kind, "amount": str(amount), "label": row.label},
    )
    alert_role(
        farm=farm,
        role_code=Role.SystemCode.OWNER,
        exclude=user,
        kind="SPENDING",
        title="Dépense à approuver",
        body=f"{row.label or row.get_kind_display()} : {_fcfa(amount)}",
        link="/app/approvals",
    )
    return row


def _locked(request_id, farm) -> SpendingRequest:
    row = SpendingRequest.objects.select_for_update().get(pk=request_id, farm=farm)
    if row.status != SpendingRequest.Status.PENDING:
        raise ValueError("Cette dépense a déjà été traitée.")
    return row


def _assert_owner(user, farm) -> None:
    if not user_can_approve_financial(user=user, farm=farm):
        raise PermissionError("Seul le propriétaire peut décider d'une dépense.")


@transaction.atomic
def approve_spending(*, request_id, farm, user) -> SpendingRequest:
    """Approuve et sort l'argent de la caisse en une seule opération."""
    from apps.employees.payroll_services import pay_advance, pay_salary

    _assert_owner(user, farm)
    row = _locked(request_id, farm)
    if row.kind == SpendingRequest.Kind.EXPENSE:
        row.transaction = apply_account_movement(
            farm=farm,
            account=row.cash_account,
            tx_type=FinancialTransaction.TxType.OUT,
            amount_xof=row.amount_xof,
            category=row.category or "EXPENSE",
            reference=row.label,
            notes=row.notes,
            user=user,
        )
    elif row.kind == SpendingRequest.Kind.ADVANCE:
        row.transaction = pay_advance(
            farm=farm,
            employee=row.employee,
            amount_xof=row.amount_xof,
            cash_account=row.cash_account,
            user=user,
            notes=row.notes,
        ).treasury_transaction
    else:
        row.transaction = pay_salary(
            farm=farm,
            employee=row.employee,
            cash_account=row.cash_account,
            user=user,
            period_start=row.period_start,
            period_end=row.period_end,
            gross_xof=row.amount_xof,
            notes=row.notes,
        ).treasury_transaction
    return _decide(row, user, SpendingRequest.Status.APPROVED)


@transaction.atomic
def reject_spending(*, request_id, farm, user, note: str = "") -> SpendingRequest:
    _assert_owner(user, farm)
    return _decide(
        _locked(request_id, farm), user, SpendingRequest.Status.REJECTED, note
    )


@transaction.atomic
def cancel_spending(*, request_id, farm, user) -> SpendingRequest:
    row = _locked(request_id, farm)
    if row.requested_by_id != user.id:
        raise PermissionError("Seule la personne qui a préparé la dépense peut l'annuler.")
    return _decide(row, user, SpendingRequest.Status.CANCELLED)


def _decide(row, user, status, note: str = "") -> SpendingRequest:
    row.status = status
    row.decided_by = user
    row.decided_at = timezone.now()
    row.decision_note = note[:255]
    row.save()
    log_action(
        user=user,
        farm=row.farm,
        action={"APPROVED": "APPROVE", "REJECTED": "REJECT"}.get(status, "CANCEL"),
        entity_type="SpendingRequest",
        entity_id=str(row.id),
        new_value={"amount": str(row.amount_xof), "note": row.decision_note},
    )
    if row.requested_by_id and row.requested_by_id != user.id:
        verdict = "approuvée" if status == SpendingRequest.Status.APPROVED else "refusée"
        alert_user(
            farm=row.farm,
            user=row.requested_by,
            kind="SPENDING",
            title=f"Dépense {verdict}",
            body=f"{row.label or row.get_kind_display()} : {_fcfa(row.amount_xof)}. "
            f"{row.decision_note}".strip(),
            link="/app/approvals",
        )
    return row
