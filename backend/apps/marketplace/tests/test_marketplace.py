import pytest
from rest_framework.test import APIClient

from apps.farms.demo_seed import seed_demo_platform
from apps.marketplace.models import MarketListing, MarketOffer
from apps.notifications.models import OutboundMessage
from apps.permissions.models import Role

pytestmark = pytest.mark.django_db


@pytest.fixture
def demo(db):
    return seed_demo_platform(reset=True)


def _client(demo, role):
    c = APIClient()
    c.force_authenticate(user=demo["users"][role])
    c.credentials(HTTP_X_FARM_ID=str(demo["farm"].id))
    return c


def test_publish_receive_offer_and_accept(demo):
    seller = demo["users"][Role.SystemCode.FARM_MANAGER]
    seller.phone = "76 11 22 33"
    seller.save(update_fields=["phone"])
    sales = _client(demo, Role.SystemCode.FARM_MANAGER)
    batch = demo["farm"].animal_batches.first()
    res = sales.post(
        "/api/market/mine/",
        {"batch": str(batch.id), "title": "Poulets prêts", "quantity": 5, "unit_price_xof": 3500,
         "region": "Bamako"},
        format="json",
    )
    assert res.status_code == 201, res.content
    listing_id = res.json()["id"]

    public = APIClient()
    listed = public.get("/api/market/").json()
    items = listed["results"] if isinstance(listed, dict) else listed
    assert any(i["id"] == listing_id for i in items)
    assert all("buyer_phone" not in i and "created_by" not in i for i in items)

    offer = public.post(
        f"/api/market/listings/{listing_id}/offers/",
        {"buyer_name": "Sidi", "buyer_phone": "+223 70 00 00 00", "quantity": 5, "unit_price_xof": 3200},
        format="json",
    )
    assert offer.status_code == 201, offer.content
    assert OutboundMessage.objects.filter(kind="MARKET_OFFER").exists()

    mine = sales.get("/api/market/mine/").json()
    rows = mine["results"] if isinstance(mine, dict) else mine
    assert rows[0]["new_offers"] == 1 and rows[0]["best_offer_xof"] == 3200

    offer_id = sales.get(f"/api/market/mine/{listing_id}/offers/").json()[0]["id"]
    decided = sales.post(f"/api/market/offers/{offer_id}/decision/", {"decision": "accept"}, format="json")
    assert decided.status_code == 200
    assert MarketListing.objects.get(id=listing_id).status == MarketListing.Status.RESERVED
    # Une annonce réservée disparaît du marché public.
    assert public.post(
        f"/api/market/listings/{listing_id}/offers/",
        {"buyer_name": "X", "buyer_phone": "70000001", "quantity": 1, "unit_price_xof": 100},
        format="json",
    ).status_code == 404


def test_offer_validation(demo):
    listing = MarketListing.objects.create(
        farm=demo["farm"], title="Moutons", quantity=3, unit_price_xof=90000
    )
    public = APIClient()
    too_many = public.post(
        f"/api/market/listings/{listing.id}/offers/",
        {"buyer_name": "A", "buyer_phone": "70000000", "quantity": 9, "unit_price_xof": 80000},
        format="json",
    )
    assert too_many.status_code == 400
    bad_phone = public.post(
        f"/api/market/listings/{listing.id}/offers/",
        {"buyer_name": "A", "buyer_phone": "12", "quantity": 1, "unit_price_xof": 80000},
        format="json",
    )
    assert bad_phone.status_code == 400
    assert not MarketOffer.objects.exists()


def test_owner_reads_but_does_not_publish(demo):
    res = _client(demo, Role.SystemCode.OWNER).post(
        "/api/market/mine/", {"title": "x", "quantity": 1, "unit_price_xof": 1}, format="json"
    )
    assert res.status_code == 403
