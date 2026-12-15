from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.sales.models import SalesOrder, SalesOrderItem
from apps.species.models import Species
from apps.traceability.models import TraceCertificate

User = get_user_model()


@pytest.fixture
def trace_ctx(db):
    user = User.objects.create_user(username="trace_mgr", password="Passw0rd!")
    farm = Farm.objects.create(name="Ferme Trace", slug="ferme-trace")
    add_owner_as_manager(farm=farm, user=user)
    species = Species.objects.create(code=Species.Code.CATTLE, name="Bovins")
    animal = Animal.objects.create(
        farm=farm,
        internal_id="TR-001",
        tag_number="ML-99",
        species=species,
        status=Animal.Status.ACTIVE,
        origin="Marché de Sikasso",
        birth_date=date(2024, 1, 15),
    )
    partner = BusinessPartner.objects.create(
        farm=farm, name="Client Bamako", partner_type="CLIENT"
    )
    order = SalesOrder.objects.create(
        farm=farm,
        number="VC-2026-00001",
        customer=partner,
        ordered_at=date.today(),
        total_xof=Decimal("150000"),
    )
    SalesOrderItem.objects.create(
        farm=farm,
        order=order,
        animal=animal,
        description="Bovin TR-001",
        quantity_ordered=Decimal("1"),
        unit="tête",
        unit_price_xof=Decimal("150000"),
        line_total_xof=Decimal("150000"),
    )
    client = APIClient()
    client.force_authenticate(user=user)
    client.credentials(HTTP_X_FARM_ID=str(farm.id))
    return {
        "client": client,
        "farm": farm,
        "animal": animal,
        "partner": partner,
        "order": order,
    }


@pytest.mark.django_db
def test_lookup_and_dossier(trace_ctx):
    client = trace_ctx["client"]
    animal = trace_ctx["animal"]

    look = client.get("/api/traceability/lookup/", {"q": "TR-001"})
    assert look.status_code == status.HTTP_200_OK
    assert any(a["internal_id"] == "TR-001" for a in look.data["animals"])

    dossier = client.get("/api/traceability/dossier/", {"animal": str(animal.id)})
    assert dossier.status_code == status.HTTP_200_OK
    assert dossier.data["origin"] == "Marché de Sikasso"
    kinds = [e["kind"] for e in dossier.data["events"]]
    assert "ORIGIN" in kinds
    assert "SALE" in kinds


@pytest.mark.django_db
def test_issue_certificate_and_pdf(trace_ctx):
    client = trace_ctx["client"]
    animal = trace_ctx["animal"]
    partner = trace_ctx["partner"]
    order = trace_ctx["order"]

    res = client.post(
        "/api/traceability/certificates/",
        {
            "animal_id": str(animal.id),
            "customer_id": str(partner.id),
            "sales_order_id": str(order.id),
            "notes": "Vente marché",
        },
        format="json",
    )
    assert res.status_code == status.HTTP_201_CREATED
    assert res.data["number"].startswith("TRC-")
    assert res.data["snapshot"]["origin"] == "Marché de Sikasso"
    assert TraceCertificate.objects.filter(farm=trace_ctx["farm"]).count() == 1

    pdf = client.get(f"/api/traceability/certificates/{res.data['id']}/pdf/")
    assert pdf.status_code == status.HTTP_200_OK
    assert pdf["Content-Type"] == "application/pdf"
    assert pdf.content[:4] == b"%PDF"
