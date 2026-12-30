"""Circuit du coursier : confier, enlever, livrer, vérifier et clôturer.

Le stock baisse au départ de la ferme. La vente et la facture ne sont créées
qu'à la clôture par le gérant, sur les quantités réellement livrées.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from apps.audit.services import log_action
from apps.common.documents import next_document_number
from apps.deliveries.models import DeliveryNote, DeliveryNoteItem
from apps.deliveries.services import confirm_delivery
from apps.farms.models import FarmMembership
from apps.inventory.models import StockMovement
from apps.inventory.services import apply_stock_movement
from apps.invoicing.models import Invoice, InvoiceItem
from apps.permissions.models import Role
from apps.sales.models import SalesOrder, SalesOrderItem
from apps.support.alerts import alert_role, alert_user

from .models import ZERO, DeliveryMission, MissionEvent, MissionLine

User = get_user_model()
Status = DeliveryMission.Status
Kind = MissionEvent.Kind


def farm_couriers(farm):
    """Coursiers actifs de cette ferme."""
    ids = FarmMembership.objects.filter(
        farm=farm, is_active=True, role__code=Role.SystemCode.COURIER
    ).values("user_id")
    return User.objects.filter(pk__in=ids, is_active=True).order_by(
        "first_name", "username"
    )


def _qty(value, label: str = "Quantité") -> Decimal:
    try:
        number = Decimal(str(value if value not in (None, "") else 0))
    except InvalidOperation as exc:
        raise ValueError(f"{label} invalide.") from exc
    if not number.is_finite() or number < 0:
        raise ValueError(f"{label} invalide.")
    return number.quantize(Decimal("0.001"))


def _show(value: Decimal) -> str:
    return f"{value.normalize():f}"


def _event(mission, kind, user, note="", at=None, photo=None) -> MissionEvent:
    event = MissionEvent(
        mission=mission,
        kind=kind,
        user=user,
        note=note or "",
        happened_at=at or timezone.now(),
    )
    if photo is not None:
        event.photo.save(photo.name, photo, save=False)
    event.save()
    log_action(
        user=user,
        farm=mission.farm,
        action=kind,
        entity_type="DeliveryMission",
        entity_id=str(mission.id),
        new_value={"number": mission.number, "status": mission.status, "note": note or ""},
    )
    return event


def _alert_manager(mission, title: str, body: str = "") -> None:
    alert_role(
        farm=mission.farm,
        role_code=Role.SystemCode.FARM_MANAGER,
        kind="DELIVERY",
        title=title,
        body=body or f"Client : {mission.customer.name}",
        link="/app/deliveries",
    )


def _past(at):
    """Heure du téléphone pour une saisie hors ligne ; jamais dans le futur."""
    now = timezone.now()
    return min(at, now) if at else now


def _locked(mission_id, farm, *, courier=None) -> DeliveryMission:
    qs = DeliveryMission.objects.select_for_update().filter(farm=farm)
    if courier is not None:
        qs = qs.filter(courier=courier)
    return qs.get(pk=mission_id)


@transaction.atomic
def create_mission(
    *,
    farm,
    user,
    courier,
    customer=None,
    sales_order=None,
    lines=None,
    scheduled_for=None,
    address: str = "",
    contact_phone: str = "",
    instructions: str = "",
) -> DeliveryMission:
    if not farm_couriers(farm).filter(pk=courier.pk).exists():
        raise ValueError("Choisissez un coursier actif de la ferme.")
    if sales_order is not None:
        if sales_order.farm_id != farm.id:
            raise ValueError("Commande hors ferme.")
        if sales_order.status in (SalesOrder.Status.CANCELLED, SalesOrder.Status.DELIVERED):
            raise ValueError("Cette commande ne peut plus être livrée.")
        if sales_order.delivery_missions.exclude(
            status__in=(Status.CLOSED, Status.CANCELLED)
        ).exists():
            raise ValueError("Une livraison est déjà en cours pour cette commande.")
        customer = sales_order.customer
        lines = [
            {
                "product": item.product,
                "order_item": item,
                "quantity": item.quantity_ordered - item.quantity_delivered,
                "unit_price_xof": item.unit_price_xof,
            }
            for item in sales_order.items.select_related("product")
            if item.product_id and item.quantity_ordered > item.quantity_delivered
        ]
        if not lines:
            raise ValueError("Aucun produit de cette commande ne reste à livrer.")
    if customer is None or customer.farm_id != farm.id:
        raise ValueError("Choisissez un client de la ferme.")
    if not lines:
        raise ValueError("Ajoutez au moins un produit.")

    mission = DeliveryMission.objects.create(
        farm=farm,
        number=next_document_number(DeliveryMission, farm, "LV"),
        courier=courier,
        customer=customer,
        sales_order=sales_order,
        scheduled_for=scheduled_for or timezone.localdate(),
        address=address or customer.address or customer.city,
        contact_phone=contact_phone or customer.phone,
        instructions=instructions,
        assigned_by=user,
    )
    for line in lines:
        product = line["product"]
        if product.farm_id != farm.id:
            raise ValueError("Produit hors ferme.")
        quantity = _qty(line["quantity"])
        if quantity <= 0:
            raise ValueError(f"Indiquez la quantité de {product.name}.")
        price = line.get("unit_price_xof")
        MissionLine.objects.create(
            mission=mission,
            product=product,
            order_item=line.get("order_item"),
            label=product.name,
            unit=product.unit,
            unit_price_xof=product.sale_price_xof if price is None else price,
            quantity_planned=quantity,
        )
    _event(mission, Kind.ASSIGNED, user, instructions)
    alert_user(
        farm=farm,
        user=courier,
        kind="DELIVERY",
        title=f"Nouvelle livraison pour {customer.name}",
        body=f"{mission.number}, le {mission.scheduled_for:%d/%m/%Y}. {mission.address}",
        link="/app/courier",
    )
    return mission


def _by_line(mission, entries) -> dict:
    """Associe les quantités envoyées aux lignes ; une ligne inconnue est refusée."""
    lines = {str(line.id): line for line in mission.lines.select_related("product__inventory_item")}
    sent = {}
    for entry in entries or []:
        if not isinstance(entry, dict) or str(entry.get("id")) not in lines:
            raise ValueError("Produit inconnu dans cette livraison.")
        sent[str(entry["id"])] = entry
    return {line: sent.get(key) for key, line in lines.items()}


def _move_stock(mission, line, movement_type, quantity, user, reason) -> None:
    product = line.product
    if quantity <= 0 or not (product.track_stock and product.inventory_item_id):
        return
    try:
        apply_stock_movement(
            farm=mission.farm,
            item=product.inventory_item,
            movement_type=movement_type,
            quantity=quantity,
            reference=mission.number,
            reason=reason,
            user=user,
        )
    except ValueError as exc:
        raise ValueError(f"{product.name} : {exc}") from exc


@transaction.atomic
def pick_up(*, mission_id, farm, courier, lines=None, note="", at=None) -> DeliveryMission:
    """Le coursier quitte la ferme : les quantités enlevées sortent du stock."""
    mission = _locked(mission_id, farm, courier=courier)
    if mission.status != Status.ASSIGNED:
        raise ValueError("Ces produits ont déjà été enlevés ou la livraison est annulée.")
    total = ZERO
    for line, entry in _by_line(mission, lines).items():
        quantity = (
            line.quantity_planned if entry is None else _qty(entry.get("quantity_picked_up"))
        )
        if quantity > line.quantity_planned:
            raise ValueError(
                f"{line.label} : le gérant a prévu {_show(line.quantity_planned)} {line.unit}."
            )
        line.quantity_picked_up = quantity
        line.save(update_fields=["quantity_picked_up", "updated_at"])
        _move_stock(
            mission, line, StockMovement.MovementType.OUT, quantity, courier,
            "Enlèvement par le coursier",
        )
        total += quantity
    if total <= 0:
        raise ValueError("Indiquez au moins une quantité enlevée.")
    mission.status = Status.PICKED_UP
    mission.picked_up_at = _past(at)
    mission.save(update_fields=["status", "picked_up_at", "updated_at"])
    _event(mission, Kind.PICKED_UP, courier, note, mission.picked_up_at)
    return mission


def _apply_result(mission, entries, *, keep_missing: bool) -> None:
    for line, entry in _by_line(mission, entries).items():
        if entry is None:
            if keep_missing:
                continue
            raise ValueError(f"{line.label} : indiquez la quantité livrée.")
        delivered = _qty(entry.get("quantity_delivered"), "Quantité livrée")
        lost = _qty(entry.get("quantity_lost"), "Quantité perdue")
        returned = line.quantity_picked_up - delivered - lost
        if returned < 0:
            raise ValueError(
                f"{line.label} : livré et perdu dépassent les "
                f"{_show(line.quantity_picked_up)} {line.unit} enlevés."
            )
        reason = str(entry.get("loss_reason") or "").strip()[:255]
        if lost > 0 and not (reason or line.loss_reason):
            raise ValueError(f"{line.label} : expliquez la perte.")
        line.quantity_delivered = delivered
        line.quantity_lost = lost
        line.quantity_returned = returned
        line.loss_reason = (reason or line.loss_reason) if lost > 0 else ""
        line.save()


@transaction.atomic
def deliver(
    *, mission_id, farm, courier, lines, receiver_name="", cash_collected_xof=0,
    note="", at=None, photo=None,
) -> DeliveryMission:
    """Le coursier confirme ce qu'il a remis, ce qu'il rapporte et ce qui est perdu."""
    mission = _locked(mission_id, farm, courier=courier)
    if mission.status == Status.ASSIGNED:
        raise ValueError("Confirmez d'abord l'enlèvement des produits.")
    if mission.status != Status.PICKED_UP:
        raise ValueError("Cette livraison est déjà confirmée.")
    _apply_result(mission, lines, keep_missing=False)
    mission.status = Status.DELIVERED
    mission.delivered_at = max(_past(at), mission.picked_up_at)
    mission.receiver_name = str(receiver_name or "").strip()[:150]
    mission.cash_collected_xof = _qty(cash_collected_xof, "Montant").quantize(Decimal("1"))
    mission.save()
    _event(mission, Kind.DELIVERED, courier, note, mission.delivered_at, photo)
    _alert_manager(mission, f"Livraison {mission.number} à vérifier")
    return mission


@transaction.atomic
def report_incident(*, mission_id, farm, courier, note, at=None, photo=None) -> DeliveryMission:
    mission = _locked(mission_id, farm, courier=courier)
    if mission.status in (Status.CLOSED, Status.CANCELLED):
        raise ValueError("Cette livraison est terminée.")
    note = str(note or "").strip()
    if not note:
        raise ValueError("Décrivez l'incident.")
    _event(mission, Kind.INCIDENT, courier, note, _past(at), photo)
    _alert_manager(mission, f"Incident sur la livraison {mission.number}", note)
    return mission


@transaction.atomic
def cancel_mission(*, mission_id, farm, user, note="") -> DeliveryMission:
    """Annulation par le gérant ; les produits déjà enlevés reviennent en stock."""
    mission = _locked(mission_id, farm)
    if mission.status not in (Status.ASSIGNED, Status.PICKED_UP):
        raise ValueError("Une livraison confirmée se clôture, elle ne s'annule plus.")
    for line in mission.lines.select_related("product__inventory_item"):
        _move_stock(
            mission, line, StockMovement.MovementType.RETURN, line.quantity_picked_up,
            user, "Livraison annulée",
        )
        line.quantity_returned = line.quantity_picked_up
        line.save(update_fields=["quantity_returned", "updated_at"])
    mission.status = Status.CANCELLED
    mission.save(update_fields=["status", "updated_at"])
    _event(mission, Kind.CANCELLED, user, note)
    return mission


@transaction.atomic
def close_mission(
    *, mission_id, farm, user, lines=None, note="", cash_account=None,
    cash_received_xof=None, method="CASH",
) -> DeliveryMission:
    """Le gérant vérifie : retours en stock, vente, facture et argent remis."""
    mission = _locked(mission_id, farm)
    if mission.status != Status.DELIVERED:
        raise ValueError("Le coursier n'a pas encore confirmé cette livraison.")
    _apply_result(mission, lines, keep_missing=True)
    items = list(mission.lines.select_related("product__inventory_item", "order_item"))
    for line in items:
        _move_stock(
            mission, line, StockMovement.MovementType.RETURN, line.quantity_returned,
            user, "Retour de livraison",
        )
    delivered = [line for line in items if line.quantity_delivered > 0]
    cash = _qty(
        mission.cash_collected_xof if cash_received_xof is None else cash_received_xof,
        "Montant",
    ).quantize(Decimal("1"))
    if delivered:
        _register_sale(mission, delivered, user)
    if cash > 0:
        if mission.invoice is None:
            raise ValueError("Rien n'a été livré : aucun encaissement à enregistrer.")
        if cash_account is None or cash_account.farm_id != farm.id:
            raise ValueError("Choisissez la caisse qui reçoit l'argent.")
        from apps.payments.services import pay_invoice

        pay_invoice(
            invoice=mission.invoice,
            amount_xof=cash,
            method=method,
            cash_account=cash_account,
            user=user,
            notes=f"Remis par le coursier, livraison {mission.number}",
        )
    mission.cash_collected_xof = cash
    mission.status = Status.CLOSED
    mission.closed_at = timezone.now()
    mission.closed_by = user
    mission.save()
    _event(mission, Kind.CLOSED, user, note)
    return mission


def _register_sale(mission, lines, user) -> None:
    """Commande, bon de livraison et facture sur les quantités livrées."""
    farm, order = mission.farm, mission.sales_order
    if order is None:
        order = SalesOrder.objects.create(
            farm=farm,
            number=next_document_number(SalesOrder, farm, "CV"),
            created_by=user,
            status=SalesOrder.Status.CONFIRMED,
            customer=mission.customer,
            ordered_at=timezone.localdate(mission.delivered_at),
            notes=f"Livraison {mission.number}",
        )
        for line in lines:
            line.order_item = SalesOrderItem.objects.create(
                farm=farm,
                order=order,
                product=line.product,
                description=line.label,
                quantity_ordered=line.quantity_delivered,
                unit=line.unit,
                unit_price_xof=line.unit_price_xof,
                line_total_xof=_total(line),
            )
            line.save(update_fields=["order_item", "updated_at"])
            order.total_xof += _total(line)
        order.save(update_fields=["total_xof", "updated_at"])
        mission.sales_order = order

    note = DeliveryNote.objects.create(
        farm=farm,
        number=next_document_number(DeliveryNote, farm, "BL"),
        sales_order=order,
        delivered_at=timezone.localdate(mission.delivered_at),
        notes=f"Coursier, livraison {mission.number}",
    )
    for line in lines:
        DeliveryNoteItem.objects.create(
            farm=farm,
            delivery=note,
            order_item=line.order_item,
            quantity_delivered=line.quantity_delivered,
        )
    # Le stock est déjà sorti à l'enlèvement.
    confirm_delivery(delivery=note, user=user, stock_already_out=True)
    DeliveryNote.objects.filter(pk=note.pk).update(delivered_by=mission.courier)
    mission.delivery_note = note

    # Une commande déjà facturée en entier ne l'est pas une seconde fois.
    mission.invoice = (
        Invoice.objects.filter(
            farm=farm,
            sales_order=order,
            delivery_note__isnull=True,
            invoice_type=Invoice.InvoiceType.CUSTOMER,
        )
        .exclude(status=Invoice.Status.CANCELLED)
        .first()
    )
    if mission.invoice is None:
        total = sum((_total(line) for line in lines), ZERO)
        mission.invoice = Invoice.objects.create(
            farm=farm,
            number=next_document_number(Invoice, farm, "FC"),
            invoice_type=Invoice.InvoiceType.CUSTOMER,
            status=Invoice.Status.ISSUED,
            partner=order.customer,
            sales_order=order,
            delivery_note=note,
            issued_at=timezone.localdate(),
            created_by=user,
            subtotal_xof=total,
            total_xof=total,
            notes=f"Livraison {mission.number}",
        )
        for line in lines:
            InvoiceItem.objects.create(
                farm=farm,
                invoice=mission.invoice,
                product=line.product,
                description=line.label,
                quantity=line.quantity_delivered,
                unit=line.unit,
                unit_price_xof=line.unit_price_xof,
                line_total_xof=_total(line),
            )


def _total(line) -> Decimal:
    return (line.quantity_delivered * line.unit_price_xof).quantize(Decimal("1"))


def mission_summary(missions) -> dict:
    """Suivi des coursiers : livraisons, retours et pertes valorisées."""
    couriers: dict = {}
    totals = {"missions": 0, "delivered_xof": ZERO, "lost_xof": ZERO, "returned_xof": ZERO}
    for mission in missions:
        name = mission.courier.get_full_name() or mission.courier.username
        row = couriers.setdefault(
            mission.courier_id,
            {
                "courier_id": str(mission.courier_id),
                "name": name,
                "missions": 0,
                "open": 0,
                "delivered_xof": ZERO,
                "returned_xof": ZERO,
                "lost_xof": ZERO,
            },
        )
        row["missions"] += 1
        totals["missions"] += 1
        if mission.status in (Status.ASSIGNED, Status.PICKED_UP, Status.DELIVERED):
            row["open"] += 1
        for line in mission.lines.all():
            for key in ("delivered", "returned", "lost"):
                value = getattr(line, f"quantity_{key}") * line.unit_price_xof
                row[f"{key}_xof"] += value
                totals[f"{key}_xof"] += value

    def out(row):
        return {k: str(v.quantize(Decimal("1"))) if isinstance(v, Decimal) else v for k, v in row.items()}

    return {**out(totals), "couriers": [out(r) for r in couriers.values()]}
