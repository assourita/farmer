"""Consolidation multi-fermes pour un propriétaire (plusieurs sites)."""

from decimal import Decimal

from django.db.models import F, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.farms.models import Farm, FarmMembership
from apps.inventory.models import InventoryItem
from apps.invoicing.models import Invoice
from apps.livestock.models import Animal
from apps.permissions.models import Role
from apps.permissions.services import membership_role_codes
from apps.tasks.models import Task
from apps.treasury.models import CashAccount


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

    return {
        "farm_id": str(farm.id),
        "farm_name": farm.name,
        "farm_slug": farm.slug,
        "farm_status": farm.status,
        "city": getattr(farm, "city", "") or "",
        "region": getattr(farm, "region", "") or "",
        "animals_total": animals_total,
        "animals_sick": animals_sick,
        "treasury_xof": str(treasury.quantize(Decimal("1"))),
        "receivable_xof": str(receivable.quantize(Decimal("1"))),
        "payable_xof": str(payable.quantize(Decimal("1"))),
        "low_stock_count": low_stock,
        "overdue_tasks": overdue_tasks,
    }


def owner_consolidation(*, user) -> dict:
    memberships = _owned_memberships(user=user)
    farms = []
    totals = {
        "farms_count": 0,
        "animals_total": 0,
        "animals_sick": 0,
        "treasury_xof": Decimal("0"),
        "receivable_xof": Decimal("0"),
        "payable_xof": Decimal("0"),
        "low_stock_count": 0,
        "overdue_tasks": 0,
    }
    for m in memberships:
        snap = farm_snapshot(farm=m.farm)
        snap["is_default"] = m.is_default
        snap["membership_id"] = str(m.id)
        farms.append(snap)
        totals["farms_count"] += 1
        totals["animals_total"] += snap["animals_total"]
        totals["animals_sick"] += snap["animals_sick"]
        totals["treasury_xof"] += Decimal(snap["treasury_xof"])
        totals["receivable_xof"] += Decimal(snap["receivable_xof"])
        totals["payable_xof"] += Decimal(snap["payable_xof"])
        totals["low_stock_count"] += snap["low_stock_count"]
        totals["overdue_tasks"] += snap["overdue_tasks"]

    return {
        "generated_at": timezone.now().isoformat(),
        "farms": farms,
        "totals": {
            **totals,
            "treasury_xof": str(totals["treasury_xof"].quantize(Decimal("1"))),
            "receivable_xof": str(totals["receivable_xof"].quantize(Decimal("1"))),
            "payable_xof": str(totals["payable_xof"].quantize(Decimal("1"))),
        },
    }
