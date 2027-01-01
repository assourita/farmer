"""Farm-scoped reporting aggregates derived from operational data."""

from decimal import Decimal

from django.db.models import Count, F, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.batches.models import AnimalBatch
from apps.inventory.models import InventoryItem
from apps.invoicing.models import Invoice
from apps.livestock.models import Animal
from apps.payments.models import Payment
from apps.purchasing.models import PurchaseRequest
from apps.sales.models import SalesOrder
from apps.tasks.models import Task
from apps.treasury.models import CashAccount


def _money(qs, field="total_xof") -> Decimal:
    return qs.aggregate(total=Coalesce(Sum(field), Decimal("0")))["total"]


def livestock_summary(*, farm) -> dict:
    by_species = list(
        Animal.objects.filter(farm=farm, is_archived=False)
        .values("species__code", "species__name")
        .annotate(count=Count("id"))
        .order_by("species__name")
    )
    by_status = list(
        Animal.objects.filter(farm=farm, is_archived=False)
        .values("status")
        .annotate(count=Count("id"))
        .order_by("status")
    )
    batches = list(
        AnimalBatch.objects.filter(farm=farm)
        .values("code", "name", "current_count", "initial_count", "status")
        .order_by("code")
    )
    poultry = (
        AnimalBatch.objects.filter(
            farm=farm, species__code="POULTRY", status=AnimalBatch.Status.ACTIVE
        ).aggregate(n=Sum("current_count"))["n"]
        or 0
    )
    return {
        "poultry_count": poultry,
        "total_animals": Animal.objects.filter(farm=farm, is_archived=False).count(),
        "by_species": by_species,
        "by_status": by_status,
        "batches": batches,
        "generated_at": timezone.now().isoformat(),
    }


def inventory_summary(*, farm) -> dict:
    items = InventoryItem.objects.filter(farm=farm, is_active=True)
    low_qs = items.filter(quantity_on_hand__lte=F("alert_threshold"))
    value = Decimal("0")
    for item in items:
        price = item.indicative_purchase_price or Decimal("0")
        value += (item.quantity_on_hand or Decimal("0")) * price
    return {
        "items_count": items.count(),
        "low_stock_count": low_qs.count(),
        "estimated_stock_value_xof": str(value.quantize(Decimal("1"))),
        "low_stock": list(
            low_qs.values(
                "code", "name", "quantity_on_hand", "alert_threshold", "unit"
            )
        ),
        "generated_at": timezone.now().isoformat(),
    }


def commercial_summary(*, farm) -> dict:
    sales = SalesOrder.objects.filter(farm=farm).exclude(status="CANCELLED")
    purchases = PurchaseRequest.objects.filter(farm=farm)
    invoices = Invoice.objects.filter(farm=farm).exclude(status=Invoice.Status.CANCELLED)
    customer_inv = invoices.filter(invoice_type=Invoice.InvoiceType.CUSTOMER)
    supplier_inv = invoices.filter(invoice_type=Invoice.InvoiceType.SUPPLIER)
    customer_total = _money(customer_inv)
    customer_paid = _money(customer_inv, "amount_paid_xof")
    supplier_total = _money(supplier_inv)
    supplier_paid = _money(supplier_inv, "amount_paid_xof")
    return {
        "sales_orders_count": sales.count(),
        "sales_total_xof": str(_money(sales)),
        "purchase_requests_pending": purchases.filter(
            status=PurchaseRequest.Status.PENDING_APPROVAL
        ).count(),
        "customer_invoiced_xof": str(customer_total),
        "customer_paid_xof": str(customer_paid),
        "customer_receivable_xof": str(customer_total - customer_paid),
        "supplier_invoiced_xof": str(supplier_total),
        "supplier_paid_xof": str(supplier_paid),
        "supplier_payable_xof": str(supplier_total - supplier_paid),
        "generated_at": timezone.now().isoformat(),
    }


def finance_summary(*, farm) -> dict:
    accounts = list(
        CashAccount.objects.filter(farm=farm, is_active=True).values(
            "code", "name", "account_type", "balance_xof"
        )
    )
    treasury_total = sum(
        (a["balance_xof"] or Decimal("0") for a in accounts), Decimal("0")
    )
    payments_in = Payment.objects.filter(
        farm=farm,
        direction=Payment.Direction.INBOUND,
        status=Payment.Status.CONFIRMED,
    ).aggregate(total=Coalesce(Sum("amount_xof"), Decimal("0")))["total"]
    payments_out = Payment.objects.filter(
        farm=farm,
        direction=Payment.Direction.OUTBOUND,
        status=Payment.Status.CONFIRMED,
    ).aggregate(total=Coalesce(Sum("amount_xof"), Decimal("0")))["total"]
    overdue_tasks = Task.objects.filter(farm=farm, status=Task.Status.OVERDUE).count()
    return {
        "treasury_total_xof": str(treasury_total),
        "accounts": [
            {**a, "balance_xof": str(a["balance_xof"] or 0)} for a in accounts
        ],
        "payments_in_xof": str(payments_in),
        "payments_out_xof": str(payments_out),
        "overdue_tasks": overdue_tasks,
        "generated_at": timezone.now().isoformat(),
    }


def dashboard_bundle(*, farm) -> dict:
    return {
        "livestock": livestock_summary(farm=farm),
        "inventory": inventory_summary(farm=farm),
        "commercial": commercial_summary(farm=farm),
        "finance": finance_summary(farm=farm),
    }


def owner_period_snapshot(*, farm, period_start, period_end) -> dict:
    """Agrégats pour le rapport périodique gérant → propriétaire."""
    from apps.health.models import HealthRecord
    from apps.inventory.models import StockMovement
    from apps.movements.models import AnimalMovement
    from apps.purchasing.models import PurchaseOrder

    animals_alive = Animal.objects.filter(farm=farm, is_archived=False).exclude(
        status=Animal.Status.DEAD
    )
    animals_dead = Animal.objects.filter(
        farm=farm, status=Animal.Status.DEAD
    ).count()

    moves = AnimalMovement.objects.filter(
        farm=farm, moved_at__date__gte=period_start, moved_at__date__lte=period_end
    )
    births = moves.filter(movement_type=AnimalMovement.MovementType.BIRTH).aggregate(
        total=Coalesce(Sum("quantity"), 0)
    )["total"]
    deaths = moves.filter(movement_type=AnimalMovement.MovementType.DEATH).aggregate(
        total=Coalesce(Sum("quantity"), 0)
    )["total"]

    from apps.batches.models import BatchEvent
    from apps.eggs.models import EggCollection
    from apps.species.models import Species

    poultry_deaths = 0
    for ev in BatchEvent.objects.filter(
        farm=farm,
        event_type=BatchEvent.EventType.DEATH,
        event_date__gte=period_start,
        event_date__lte=period_end,
        batch__species__code=Species.Code.POULTRY,
    ):
        poultry_deaths += abs(int(ev.quantity or 0))

    egg_agg = EggCollection.objects.filter(
        farm=farm,
        collected_at__gte=period_start,
        collected_at__lte=period_end,
    ).aggregate(
        gross=Coalesce(Sum("quantity"), 0),
        broken=Coalesce(Sum("broken"), 0),
    )
    eggs_gross = int(egg_agg["gross"] or 0)
    eggs_broken = int(egg_agg["broken"] or 0)

    from apps.milk.services import milk_kpi

    milk = milk_kpi(farm=farm, date_from=period_start, date_to=period_end)

    health_count = HealthRecord.objects.filter(
        farm=farm,
        recorded_at__gte=period_start,
        recorded_at__lte=period_end,
    ).count()

    feed_out = (
        StockMovement.objects.filter(
            farm=farm,
            movement_type=StockMovement.MovementType.OUT,
            created_at__date__gte=period_start,
            created_at__date__lte=period_end,
        ).aggregate(total=Coalesce(Sum("quantity"), Decimal("0")))["total"]
        or Decimal("0")
    )

    purchases = PurchaseOrder.objects.filter(
        farm=farm,
        created_at__date__gte=period_start,
        created_at__date__lte=period_end,
    ).exclude(status="CANCELLED")
    sales = SalesOrder.objects.filter(
        farm=farm,
        created_at__date__gte=period_start,
        created_at__date__lte=period_end,
    ).exclude(status="CANCELLED")

    payments_in = Payment.objects.filter(
        farm=farm,
        direction=Payment.Direction.INBOUND,
        status=Payment.Status.CONFIRMED,
        paid_at__date__gte=period_start,
        paid_at__date__lte=period_end,
    ).aggregate(total=Coalesce(Sum("amount_xof"), Decimal("0")))["total"]
    payments_out = Payment.objects.filter(
        farm=farm,
        direction=Payment.Direction.OUTBOUND,
        status=Payment.Status.CONFIRMED,
        paid_at__date__gte=period_start,
        paid_at__date__lte=period_end,
    ).aggregate(total=Coalesce(Sum("amount_xof"), Decimal("0")))["total"]

    invoices = Invoice.objects.filter(farm=farm).exclude(status=Invoice.Status.CANCELLED)
    customer_inv = invoices.filter(invoice_type=Invoice.InvoiceType.CUSTOMER)
    supplier_inv = invoices.filter(invoice_type=Invoice.InvoiceType.SUPPLIER)
    customer_total = _money(customer_inv)
    customer_paid = _money(customer_inv, "amount_paid_xof")
    supplier_total = _money(supplier_inv)
    supplier_paid = _money(supplier_inv, "amount_paid_xof")

    live = livestock_summary(farm=farm)
    inv = inventory_summary(farm=farm)
    fin = finance_summary(farm=farm)

    return {
        "period_start": period_start.isoformat(),
        "period_end": period_end.isoformat(),
        "livestock": {
            "effectif_actuel": live["total_animals"],
            "par_espece": live["by_species"],
            "naissances": int(births or 0),
            "deces_periode": int(deaths or 0),
            "deces_lots_volailles": poultry_deaths,
            "animaux_statuts_morts": animals_dead,
            "animaux_vivants": animals_alive.count(),
        },
        "aviculture": {
            "oeufs_collectes": eggs_gross,
            "oeufs_casses": eggs_broken,
            "oeufs_nets": max(0, eggs_gross - eggs_broken),
            "deces_lots": poultry_deaths,
        },
        "lait": {
            "litres_traits": milk["liters"],
            "litres_famille": milk["home_l"],
            "litres_perdus": milk["lost_l"],
            "litres_vente": milk["net_l"],
        },
        "sante": {"actes_periode": health_count},
        "stocks": {
            "sorties_quantite": str(feed_out.quantize(Decimal("0.001"))),
            "valeur_estimee_xof": inv["estimated_stock_value_xof"],
            "articles_sous_seuil": inv["low_stock_count"],
        },
        "commercial": {
            "achats_commandes": purchases.count(),
            "achats_total_xof": str(_money(purchases, "total_xof")),
            "ventes_commandes": sales.count(),
            "ventes_total_xof": str(_money(sales)),
        },
        "finance": {
            "recettes_xof": str(payments_in or 0),
            "depenses_xof": str(payments_out or 0),
            "tresorerie_xof": fin["treasury_total_xof"],
            "creances_xof": str(customer_total - customer_paid),
            "dettes_xof": str(supplier_total - supplier_paid),
        },
        "generated_at": timezone.now().isoformat(),
    }
