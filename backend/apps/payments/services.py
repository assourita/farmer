from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from apps.audit.services import log_action
from apps.common.documents import next_document_number
from apps.invoicing.models import Invoice
from apps.permissions.services import user_can_approve_financial, user_has_permission
from apps.purchasing.models import PurchaseRequest
from apps.treasury.models import CashAccount
from apps.treasury.services import post_payment_to_treasury

from .models import Payment, PaymentAllocation


def partner_balance(*, farm, partner) -> dict:
    """Derive supplier debts / customer receivables from invoices - payments."""
    invoices = Invoice.objects.filter(farm=farm, partner=partner).exclude(
        status=Invoice.Status.CANCELLED
    )
    customer = invoices.filter(invoice_type=Invoice.InvoiceType.CUSTOMER).aggregate(
        total=Sum("total_xof"), paid=Sum("amount_paid_xof")
    )
    supplier = invoices.filter(invoice_type=Invoice.InvoiceType.SUPPLIER).aggregate(
        total=Sum("total_xof"), paid=Sum("amount_paid_xof")
    )
    cust_total = customer["total"] or Decimal("0")
    cust_paid = customer["paid"] or Decimal("0")
    supp_total = supplier["total"] or Decimal("0")
    supp_paid = supplier["paid"] or Decimal("0")
    return {
        "receivable_xof": cust_total - cust_paid,
        "payable_xof": supp_total - supp_paid,
        "customer_invoiced_xof": cust_total,
        "customer_paid_xof": cust_paid,
        "supplier_invoiced_xof": supp_total,
        "supplier_paid_xof": supp_paid,
    }


def _refresh_invoice_payment_status(invoice: Invoice) -> None:
    paid = invoice.amount_paid_xof
    if paid <= 0:
        if invoice.status != Invoice.Status.CANCELLED:
            invoice.status = Invoice.Status.ISSUED
    elif paid >= invoice.total_xof:
        invoice.status = Invoice.Status.PAID
        invoice.amount_paid_xof = invoice.total_xof
    else:
        invoice.status = Invoice.Status.PARTIALLY_PAID
    invoice.save(update_fields=["status", "amount_paid_xof", "updated_at"])


def invoice_outbound_preauthorized(invoice: Invoice) -> bool:
    """
    Décaissement déjà autorisé si :
    - le gérant a explicitement autorisé le règlement de la facture, OU
    - la facture est liée à une commande issue d'une demande d'achat APPROUVÉE.
    """
    if invoice.payment_authorized_by_id and invoice.payment_authorized_at:
        return True
    po = invoice.purchase_order
    if po is None:
        return False
    pr = po.purchase_request
    if pr is None:
        return False
    return pr.status == PurchaseRequest.Status.APPROVED


@transaction.atomic
def authorize_invoice_payment(*, invoice: Invoice, user) -> Invoice:
    """Gérant autorise le règlement (le comptable pourra ensuite enregistrer)."""
    if invoice.invoice_type != Invoice.InvoiceType.SUPPLIER:
        raise ValueError("L'autorisation de règlement concerne les factures fournisseurs.")
    if not user_can_approve_financial(user=user, farm=invoice.farm):
        raise PermissionError(
            "Seul le gérant peut autoriser un règlement fournisseur."
        )
    invoice.payment_authorized_by = user
    invoice.payment_authorized_at = timezone.now()
    invoice.save(
        update_fields=["payment_authorized_by", "payment_authorized_at", "updated_at"]
    )
    log_action(
        user=user,
        farm=invoice.farm,
        action="AUTHORIZE",
        entity_type="Invoice",
        entity_id=str(invoice.id),
        new_value={"payment_authorized": True, "number": invoice.number},
    )
    return invoice


@transaction.atomic
def record_payment(
    *,
    farm,
    direction: str,
    method: str,
    amount_xof: Decimal,
    paid_at,
    partner=None,
    cash_account: CashAccount | None = None,
    allocations: list[dict] | None = None,
    user=None,
    reference: str = "",
    notes: str = "",
    **method_fields,
) -> Payment:
    allocations = allocations or []
    alloc_total = sum((Decimal(a["amount_xof"]) for a in allocations), Decimal("0"))
    if allocations and alloc_total != Decimal(amount_xof):
        raise ValueError(
            "La somme des affectations doit égaler le montant du paiement."
        )

    if direction == Payment.Direction.OUTBOUND:
        _assert_outbound_allowed(
            farm=farm, user=user, allocations=allocations, amount_xof=amount_xof
        )

    from apps.farms.regional import assert_payment_method_allowed, currency_code

    method = assert_payment_method_allowed(farm, method)

    payment = Payment.objects.create(
        farm=farm,
        reference=reference
        or next_document_number(Payment, farm, "PAY", field="reference"),
        direction=direction,
        method=method,
        status=Payment.Status.CONFIRMED,
        amount_xof=amount_xof,
        currency=currency_code(farm)[:3],
        partner=partner,
        cash_account=cash_account,
        paid_at=paid_at,
        notes=notes,
        created_by=user,
        **method_fields,
    )

    for alloc in allocations:
        invoice = Invoice.objects.select_for_update().get(
            pk=alloc["invoice_id"], farm=farm
        )
        amount = Decimal(alloc["amount_xof"])
        if amount <= 0:
            raise ValueError("Montant d'affectation invalide.")
        remaining = invoice.total_xof - invoice.amount_paid_xof
        if amount > remaining:
            raise ValueError(
                f"Affectation supérieure au solde de la facture {invoice.number}."
            )
        PaymentAllocation.objects.create(
            farm=farm, payment=payment, invoice=invoice, amount_xof=amount
        )
        invoice.amount_paid_xof += amount
        _refresh_invoice_payment_status(invoice)

    if cash_account:
        post_payment_to_treasury(payment=payment, user=user)

    log_action(
        user=user,
        farm=farm,
        action="PAYMENT",
        entity_type="Payment",
        entity_id=str(payment.id),
        new_value={"amount": str(amount_xof), "direction": direction},
    )
    return payment


def _assert_outbound_allowed(*, farm, user, allocations, amount_xof) -> None:
    """
    Décaissement :
    - gérant : toujours (autorisation + exécution),
    - comptable : uniquement sur factures déjà autorisées / achat approuvé.
    Avance / remboursement sans facture : gérant obligatoire.
    """
    if user_can_approve_financial(user=user, farm=farm):
        return
    if not user_has_permission(user=user, farm=farm, code="payments.record"):
        raise PermissionError("Permission d'enregistrement de paiement insuffisante.")
    if not allocations:
        raise PermissionError(
            "Une avance ou un décaissement hors facture nécessite l'autorisation du gérant."
        )
    for alloc in allocations:
        invoice = Invoice.objects.select_related(
            "purchase_order", "purchase_order__purchase_request"
        ).get(pk=alloc["invoice_id"], farm=farm)
        if invoice.invoice_type != Invoice.InvoiceType.SUPPLIER:
            continue
        if not invoice_outbound_preauthorized(invoice):
            raise PermissionError(
                f"La facture {invoice.number} n'est pas encore autorisée par le gérant."
            )


@transaction.atomic
def pay_invoice(
    *,
    invoice: Invoice,
    amount_xof: Decimal,
    method: str,
    cash_account: CashAccount | None,
    user,
    paid_at=None,
    notes: str = "",
    **method_fields,
) -> Payment:
    """Record a payment allocated to one invoice; direction from invoice type."""
    if invoice.status == Invoice.Status.CANCELLED:
        raise ValueError("Impossible de payer une facture annulée.")
    if invoice.status == Invoice.Status.PAID:
        raise ValueError("Cette facture est déjà payée.")

    remaining = invoice.total_xof - invoice.amount_paid_xof
    if remaining <= 0:
        raise ValueError("Aucun solde restant sur cette facture.")
    amount = Decimal(amount_xof)
    if amount <= 0:
        raise ValueError("Montant invalide.")
    if amount > remaining:
        from apps.farms.regional import currency_label

        raise ValueError(
            f"Montant supérieur au reste dû ({remaining} {currency_label(invoice.farm)})."
        )

    direction = (
        Payment.Direction.INBOUND
        if invoice.invoice_type == Invoice.InvoiceType.CUSTOMER
        else Payment.Direction.OUTBOUND
    )

    return record_payment(
        farm=invoice.farm,
        direction=direction,
        method=method,
        amount_xof=amount,
        paid_at=paid_at or timezone.now(),
        partner=invoice.partner,
        cash_account=cash_account,
        allocations=[{"invoice_id": invoice.id, "amount_xof": amount}],
        user=user,
        notes=notes or f"Paiement facture {invoice.number}",
        **method_fields,
    )
