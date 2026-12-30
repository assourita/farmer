"""Circuit du coursier : stock au départ, retours, pertes, vente à la clôture."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.deliveries.models import DeliveryNote
from apps.eggs.services import ensure_eggs_stock_and_product
from apps.farms.demo_seed import seed_demo_platform
from apps.farms.models import Farm
from apps.invoicing.models import Invoice
from apps.missions.models import DeliveryMission
from apps.permissions.services import provision_farm_roles
from apps.sales.models import SalesOrder, SalesOrderItem

pytestmark = pytest.mark.django_db


@pytest.fixture
def ctx():
    demo = seed_demo_platform()
    farm = demo["farm"]
    DeliveryMission.objects.filter(farm=farm).delete()
    item, eggs = ensure_eggs_stock_and_product(farm=farm)
    item.quantity_on_hand = Decimal("1000")
    item.save()

    def client(code):
        c = APIClient()
        c.force_authenticate(demo["users"][code])
        c.credentials(HTTP_X_FARM_ID=str(farm.id))
        return c

    return {
        **demo,
        "item": item,
        "eggs": eggs,
        "owner": client("OWNER"),
        "manager": client("FARM_MANAGER"),
        "courier": client("COURIER"),
    }


def stock(ctx):
    ctx["item"].refresh_from_db()
    return ctx["item"].quantity_on_hand


def assign(ctx, quantity="300", **extra):
    payload = {
        "courier": str(ctx["users"]["COURIER"].id),
        "customer": str(ctx["customer"].id),
        "lines": [{"product": str(ctx["eggs"].id), "quantity": quantity}],
        **extra,
    }
    return ctx["manager"].post("/api/missions/", payload, format="json")


def act(client, mission, action, **payload):
    return client.post(f"/api/missions/{mission['id']}/{action}/", payload, format="json")


def test_full_circuit_updates_stock_sale_and_cash(ctx):
    created = assign(ctx)
    assert created.status_code == 201, created.data
    mission = created.data
    line = mission["lines"][0]["id"]
    assert stock(ctx) == 1000  # confier ne sort rien du stock

    picked = act(ctx["courier"], mission, "pickup")
    assert picked.data["status"] == "PICKED_UP"
    assert stock(ctx) == 700  # sorti au départ de la ferme

    done = act(
        ctx["courier"], mission, "deliver",
        lines=[{"id": line, "quantity_delivered": "270", "quantity_lost": "6",
                "loss_reason": "Plateau tombé"}],
        receiver_name="Mme Keïta", cash_collected_xof="20000",
    )
    assert done.status_code == 200, done.data
    assert Decimal(done.data["lines"][0]["quantity_returned"]) == 24
    assert done.data["has_incident"] is True
    assert stock(ctx) == 700
    assert not Invoice.objects.filter(farm=ctx["farm"]).exists()

    # L'argent remis doit entrer dans une caisse.
    assert act(ctx["manager"], mission, "close").status_code == 400
    assert stock(ctx) == 700
    before = ctx["cash"].balance_xof
    closed = act(ctx["manager"], mission, "close", cash_account=str(ctx["cash"].id))
    assert closed.status_code == 200, closed.data
    assert closed.data["status"] == "CLOSED"
    assert stock(ctx) == 724  # les 24 œufs rapportés reviennent, les 6 cassés non
    ctx["cash"].refresh_from_db()
    assert ctx["cash"].balance_xof == before + 20000
    invoice = Invoice.objects.get(farm=ctx["farm"])
    assert invoice.total_xof == 270 * 100
    assert invoice.status == "PARTIALLY_PAID"
    order = SalesOrder.objects.get(farm=ctx["farm"])
    assert order.status == "DELIVERED" and order.total_xof == 27000
    note = DeliveryNote.objects.get(farm=ctx["farm"])
    assert note.status == "CONFIRMED" and note.delivered_by == ctx["users"]["COURIER"]
    kinds = [e["kind"] for e in closed.data["events"]]
    assert kinds == ["ASSIGNED", "PICKED_UP", "DELIVERED", "CLOSED"]

    assert act(ctx["manager"], mission, "close").status_code == 400
    assert Invoice.objects.filter(farm=ctx["farm"]).count() == 1

    summary = ctx["owner"].get("/api/missions/summary/").data
    assert summary["lost_xof"] == "600" and summary["couriers"][0]["missions"] == 1


def test_manager_can_correct_what_the_courier_declared(ctx):
    mission = assign(ctx).data
    line = mission["lines"][0]["id"]
    act(ctx["courier"], mission, "pickup")
    act(ctx["courier"], mission, "deliver", lines=[{"id": line, "quantity_delivered": "300"}])
    closed = act(
        ctx["manager"], mission, "close",
        lines=[{"id": line, "quantity_delivered": "290"}],
    )
    assert closed.status_code == 200
    assert stock(ctx) == 710
    assert Invoice.objects.get(farm=ctx["farm"]).total_xof == 29000


def test_refusals(ctx):
    mission = assign(ctx).data
    line = mission["lines"][0]["id"]
    early = act(ctx["courier"], mission, "deliver", lines=[{"id": line, "quantity_delivered": "1"}])
    assert early.status_code == 400
    too_much = act(
        ctx["courier"], mission, "pickup", lines=[{"id": line, "quantity_picked_up": "301"}]
    )
    assert too_much.status_code == 400 and stock(ctx) == 1000
    act(ctx["courier"], mission, "pickup")
    for bad in (
        {"quantity_delivered": "301"},
        {"quantity_delivered": "290", "quantity_lost": "10"},  # perte sans explication
        {"quantity_delivered": "-1"},
        {"quantity_delivered": "abc"},
    ):
        res = act(ctx["courier"], mission, "deliver", lines=[{"id": line, **bad}])
        assert res.status_code == 400, bad
    assert act(ctx["courier"], mission, "deliver", lines=[]).status_code == 400
    assert assign(ctx, "0").status_code == 400


def test_not_enough_stock_blocks_the_departure(ctx):
    mission = assign(ctx, "5000").data
    res = act(ctx["courier"], mission, "pickup")
    assert res.status_code == 400 and "insuffisant" in res.data["detail"]
    assert DeliveryMission.objects.get(pk=mission["id"]).status == "ASSIGNED"


def test_cancel_puts_products_back(ctx):
    mission = assign(ctx).data
    act(ctx["courier"], mission, "pickup")
    assert act(ctx["manager"], mission, "cancel", note="Client absent").status_code == 200
    assert stock(ctx) == 1000


def test_order_is_partly_delivered(ctx):
    order = SalesOrder.objects.create(
        farm=ctx["farm"], number="CV-X", customer=ctx["customer"],
        ordered_at=date.today(), total_xof=10000,
    )
    SalesOrderItem.objects.create(
        farm=ctx["farm"], order=order, product=ctx["eggs"], description="Œufs",
        quantity_ordered=100, unit="œuf", unit_price_xof=100, line_total_xof=10000,
    )
    payload = {"courier": str(ctx["users"]["COURIER"].id), "sales_order": str(order.id)}
    mission = ctx["manager"].post("/api/missions/", payload, format="json").data
    # Une seule livraison à la fois par commande.
    assert ctx["manager"].post("/api/missions/", payload, format="json").status_code == 400
    line = mission["lines"][0]["id"]
    act(ctx["courier"], mission, "pickup")
    act(ctx["courier"], mission, "deliver", lines=[{"id": line, "quantity_delivered": "60"}])
    assert act(ctx["manager"], mission, "close").status_code == 200
    order.refresh_from_db()
    assert order.status == "PARTIALLY_DELIVERED"
    assert Invoice.objects.get(sales_order=order).total_xof == 6000
    # Le reste repart dans une seconde livraison, facturée à part.
    second = ctx["manager"].post("/api/missions/", payload, format="json").data
    assert Decimal(second["lines"][0]["quantity_planned"]) == 40
    act(ctx["courier"], second, "pickup")
    act(ctx["courier"], second, "deliver",
        lines=[{"id": second["lines"][0]["id"], "quantity_delivered": "40"}])
    act(ctx["manager"], second, "close")
    order.refresh_from_db()
    assert order.status == "DELIVERED"
    totals = sorted(i.total_xof for i in Invoice.objects.filter(sales_order=order))
    assert totals == [4000, 6000]
    assert stock(ctx) == 900


def test_courier_sees_only_own_missions_and_one_farm(ctx):
    from django.contrib.auth import get_user_model

    created = ctx["owner"].post(
        "/api/farms/members/",
        {"create_account": True, "first_name": "Seydou", "last_name": "Koné",
         "role_codes": ["COURIER"]},
        format="json",
    )
    assert created.status_code == 201, created.data
    assert created.data["username"] == "seydou.kone"
    assert len(created.data["temporary_password"]) == 12
    other = get_user_model().objects.get(username="seydou.kone")
    assert other.must_change_password and other.check_password(created.data["temporary_password"])

    mission = assign(ctx).data
    c = APIClient()
    c.force_authenticate(other)
    c.credentials(HTTP_X_FARM_ID=str(ctx["farm"].id))
    assert c.get("/api/missions/").data["count"] == 0
    assert c.get(f"/api/missions/{mission['id']}/").status_code == 404
    assert act(c, mission, "pickup").status_code == 404
    assert c.get("/api/sync/pull/").data["buildings"] == []

    # Rattaché à une seule ferme, sans autre rôle.
    second = Farm.objects.create(name="Autre", slug="autre")
    from apps.farms.services import add_owner_as_manager

    provision_farm_roles(second)
    add_owner_as_manager(farm=second, user=ctx["users"]["OWNER"])
    o = APIClient()
    o.force_authenticate(ctx["users"]["OWNER"])
    o.credentials(HTTP_X_FARM_ID=str(second.id))
    res = o.post(
        "/api/farms/members/", {"username": "seydou.kone", "role_codes": ["COURIER"]},
        format="json",
    )
    assert res.status_code == 400 and "une seule ferme" in res.data["detail"]
    assert not other.farm_memberships.filter(farm=second).exists()
    both = ctx["owner"].post(
        "/api/farms/members/",
        {"create_account": True, "first_name": "X", "role_codes": ["COURIER", "FARM_MANAGER"]},
        format="json",
    )
    assert both.status_code == 400
    assert not get_user_model().objects.filter(username="x").exists()


def test_offline_steps_are_applied_once(ctx):
    mission = assign(ctx).data
    line = mission["lines"][0]["id"]
    ops = [
        {"client_operation_id": str(uuid.uuid4()), "operation_type": "MISSION_PICKUP",
         "payload": {"mission": mission["id"]}, "client_created_at": "2026-12-30T08:00:00Z"},
        {"client_operation_id": str(uuid.uuid4()), "operation_type": "MISSION_DELIVER",
         "payload": {"mission": mission["id"],
                     "lines": [{"id": line, "quantity_delivered": "300"}]},
         "client_created_at": "2026-12-30T09:30:00Z"},
    ]
    for _ in range(2):
        res = ctx["courier"].post("/api/sync/push/", {"operations": ops}, format="json")
        assert [r["status"] for r in res.data["results"]] == ["SYNCED", "SYNCED"], res.data
    row = DeliveryMission.objects.get(pk=mission["id"])
    assert row.status == "DELIVERED" and stock(ctx) == 700
    assert row.picked_up_at < row.delivered_at
