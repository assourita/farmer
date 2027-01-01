"""Consolidation multi-fermes pour un propriétaire (plusieurs sites)."""

from decimal import Decimal

from django.db.models import F, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.batches.models import AnimalBatch
from apps.farms.models import Farm, FarmMembership
from apps.inventory.models import InventoryItem
from apps.invoicing.models import Invoice
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.permissions.services import membership_role_codes
from apps.tasks.models import Task
from apps.treasury.models import CashAccount, FinancialTransaction


def _plan_label(farm) -> str:
    """Formule commerciale de la ferme : abonnement en cours, sinon licence."""
    from apps.subscriptions.models import License, Subscription

    sub = (
        Subscription.objects.filter(farm=farm)
        .exclude(status__in=("CANCELLED", "EXPIRED"))
        .select_related("plan")
        .order_by("-starts_at")
        .first()
    )
    if sub:
        return sub.plan.name
    lic = License.objects.filter(farm=farm).first()
    return lic.get_license_type_display() if lic else ""


def _month_flows(farm) -> tuple[Decimal, Decimal]:
    """Entrées et sorties de trésorerie du mois en cours, hors transferts internes."""
    start = timezone.localtime().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    qs = FinancialTransaction.objects.filter(farm=farm, occurred_at__gte=start).exclude(
        category="TRANSFER"
    )
    flows = {
        row["tx_type"]: row["total"] or Decimal("0")
        for row in qs.values("tx_type").annotate(total=Sum("amount_xof"))
    }
    return (
        flows.get(FinancialTransaction.TxType.IN, Decimal("0")),
        flows.get(FinancialTransaction.TxType.OUT, Decimal("0")),
    )


def _owned_memberships(*, user):
    """Memberships where the user holds OWNER (cumul possible avec d’autres rôles)."""
    qs = (
        FarmMembership.objects.filter(user=user, is_active=True)
        .exclude(farm__status=Farm.Status.ARCHIVED)
        .select_related("farm", "role")
        .prefetch_related("roles")
        .order_by("farm__name")
    )
    owned = []
    for m in qs:
        if Role.SystemCode.OWNER in membership_role_codes(m):
            owned.append(m)
    return owned


def farm_snapshot(*, farm) -> dict:
    animals = Animal.objects.filter(farm=farm, is_archived=False).exclude(
        status=Animal.Status.DEAD
    )
    animals_total = animals.count()
    animals_sick = animals.filter(status=Animal.Status.SICK).count()

    poultry_total = (
        AnimalBatch.objects.filter(
            farm=farm, species__code="POULTRY", status=AnimalBatch.Status.ACTIVE
        ).aggregate(n=Sum("current_count"))["n"]
        or 0
    )

    treasury = CashAccount.objects.filter(farm=farm, is_active=True).aggregate(
        total=Coalesce(Sum("balance_xof"), Decimal("0"))
    )["total"]

    invoices = Invoice.objects.filter(farm=farm).exclude(
        status=Invoice.Status.CANCELLED
    )
    cust = invoices.filter(invoice_type=Invoice.InvoiceType.CUSTOMER).aggregate(
        total=Coalesce(Sum("total_xof"), Decimal("0")),
        paid=Coalesce(Sum("amount_paid_xof"), Decimal("0")),
    )
    supp = invoices.filter(invoice_type=Invoice.InvoiceType.SUPPLIER).aggregate(
        total=Coalesce(Sum("total_xof"), Decimal("0")),
        paid=Coalesce(Sum("amount_paid_xof"), Decimal("0")),
    )
    receivable = (cust["total"] or Decimal("0")) - (cust["paid"] or Decimal("0"))
    payable = (supp["total"] or Decimal("0")) - (supp["paid"] or Decimal("0"))

    low_stock = InventoryItem.objects.filter(
        farm=farm, is_active=True, quantity_on_hand__lte=F("alert_threshold")
    ).count()
    overdue_tasks = Task.objects.filter(
        farm=farm, status=Task.Status.OVERDUE
    ).count()
    members = FarmMembership.objects.filter(farm=farm, is_active=True).count()
    month_in, month_out = _month_flows(farm)

    return {
        "farm_id": str(farm.id),
        "farm_name": farm.name,
        "farm_slug": farm.slug,
        "farm_status": farm.status,
        "city": getattr(farm, "city", "") or "",
        "region": getattr(farm, "region", "") or "",
        "animals_total": animals_total,
        "poultry_total": poultry_total,
        "animals_sick": animals_sick,
        "treasury_xof": str(treasury.quantize(Decimal("1"))),
        "receivable_xof": str(receivable.quantize(Decimal("1"))),
        "payable_xof": str(payable.quantize(Decimal("1"))),
        "low_stock_count": low_stock,
        "overdue_tasks": overdue_tasks,
        "members_count": members,
        "plan_label": _plan_label(farm),
        "month_in_xof": str(month_in.quantize(Decimal("1"))),
        "month_out_xof": str(month_out.quantize(Decimal("1"))),
        "month_result_xof": str((month_in - month_out).quantize(Decimal("1"))),
    }


def owner_consolidation(*, user) -> dict:
    memberships = _owned_memberships(user=user)
    farms = []
    totals = {
        "farms_count": 0,
        "animals_total": 0,
        "poultry_total": 0,
        "animals_sick": 0,
        "treasury_xof": Decimal("0"),
        "receivable_xof": Decimal("0"),
        "payable_xof": Decimal("0"),
        "low_stock_count": 0,
        "overdue_tasks": 0,
        "members_count": 0,
        "month_result_xof": Decimal("0"),
    }
    for m in memberships:
        snap = farm_snapshot(farm=m.farm)
        snap["is_default"] = m.is_default
        snap["membership_id"] = str(m.id)
        farms.append(snap)
        totals["farms_count"] += 1
        totals["animals_total"] += snap["animals_total"]
        totals["poultry_total"] += snap["poultry_total"]
        totals["animals_sick"] += snap["animals_sick"]
        totals["treasury_xof"] += Decimal(snap["treasury_xof"])
        totals["receivable_xof"] += Decimal(snap["receivable_xof"])
        totals["payable_xof"] += Decimal(snap["payable_xof"])
        totals["low_stock_count"] += snap["low_stock_count"]
        totals["overdue_tasks"] += snap["overdue_tasks"]
        totals["members_count"] += snap["members_count"]
        totals["month_result_xof"] += Decimal(snap["month_result_xof"])

    return {
        "generated_at": timezone.now().isoformat(),
        "farms": farms,
        "totals": {
            **totals,
            "treasury_xof": str(totals["treasury_xof"].quantize(Decimal("1"))),
            "receivable_xof": str(totals["receivable_xof"].quantize(Decimal("1"))),
            "payable_xof": str(totals["payable_xof"].quantize(Decimal("1"))),
            "month_result_xof": str(totals["month_result_xof"].quantize(Decimal("1"))),
        },
    }
