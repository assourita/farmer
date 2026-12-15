from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action

from .models import CashAccount, FinancialTransaction


@transaction.atomic
def apply_account_movement(
    *,
    farm,
    account: CashAccount,
    tx_type: str,
    amount_xof: Decimal,
    occurred_at=None,
    category: str = "",
    reference: str = "",
    notes: str = "",
    payment=None,
    counterparty_account=None,
    user=None,
) -> FinancialTransaction:
    if account.farm_id != farm.id:
        raise ValueError("Compte hors ferme.")
    amount = abs(Decimal(amount_xof))
    account = CashAccount.objects.select_for_update().get(pk=account.pk)

    if tx_type == FinancialTransaction.TxType.IN:
        account.balance_xof += amount
    elif tx_type == FinancialTransaction.TxType.OUT:
        if account.balance_xof < amount:
            raise ValueError("Solde de caisse insuffisant.")
        account.balance_xof -= amount
    elif tx_type == FinancialTransaction.TxType.TRANSFER:
        raise ValueError("Utilisez transfer_between_accounts pour un transfert.")
    else:
        raise ValueError("Type de transaction invalide.")

    account.save(update_fields=["balance_xof", "updated_at"])
    return FinancialTransaction.objects.create(
        farm=farm,
        account=account,
        counterparty_account=counterparty_account,
        tx_type=tx_type,
        amount_xof=amount,
        balance_after_xof=account.balance_xof,
        category=category,
        payment=payment,
        reference=reference,
        notes=notes,
        occurred_at=occurred_at or timezone.now(),
        created_by=user,
    )


@transaction.atomic
def transfer_between_accounts(
    *, farm, from_account: CashAccount, to_account: CashAccount, amount_xof: Decimal, user=None, notes: str = ""
):
    if from_account.id == to_account.id:
        raise ValueError("Comptes identiques.")
    amount = abs(Decimal(amount_xof))
    out_tx = apply_account_movement(
        farm=farm,
        account=from_account,
        tx_type=FinancialTransaction.TxType.OUT,
        amount_xof=amount,
        category="TRANSFER",
        notes=notes,
        counterparty_account=to_account,
        user=user,
    )
    in_tx = apply_account_movement(
        farm=farm,
        account=to_account,
        tx_type=FinancialTransaction.TxType.IN,
        amount_xof=amount,
        category="TRANSFER",
        notes=notes,
        counterparty_account=from_account,
        user=user,
    )
    # Mark as transfer type on both for reporting clarity
    FinancialTransaction.objects.filter(pk__in=[out_tx.pk, in_tx.pk]).update(
        tx_type=FinancialTransaction.TxType.TRANSFER
    )
    log_action(
        user=user,
        farm=farm,
        action="TRANSFER",
        entity_type="CashAccount",
        entity_id=str(from_account.id),
        new_value={"to": str(to_account.id), "amount": str(amount)},
    )
    return out_tx, in_tx


def post_payment_to_treasury(*, payment, user=None) -> FinancialTransaction:
    from apps.payments.models import Payment

    if not payment.cash_account_id:
        raise ValueError("Compte de trésorerie requis.")
    # Avoid double posting
    existing = FinancialTransaction.objects.filter(payment=payment).first()
    if existing:
        return existing

    tx_type = (
        FinancialTransaction.TxType.IN
        if payment.direction == Payment.Direction.INBOUND
        else FinancialTransaction.TxType.OUT
    )
    return apply_account_movement(
        farm=payment.farm,
        account=payment.cash_account,
        tx_type=tx_type,
        amount_xof=payment.amount_xof,
        occurred_at=payment.paid_at,
        category="PAYMENT",
        reference=payment.reference,
        payment=payment,
        user=user,
        notes=payment.notes,
    )
