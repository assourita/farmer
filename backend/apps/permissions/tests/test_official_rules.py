import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.employees.models import Employee
from apps.employees.services import can_assign_task_to_employee
from apps.farms.models import Farm, FarmMembership
from apps.health.models import HealthRecord
from apps.health.services import create_health_record
from apps.invoicing.models import Invoice
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.payments.services import authorize_invoice_payment, invoice_outbound_preauthorized, pay_invoice, record_payment
from apps.permissions.models import Role
from apps.permissions.services import (
    provision_farm_roles,
    set_membership_roles,
    user_can_approve_financial,
    user_has_permission,
)
from apps.species.models import Species
from decimal import Decimal

User = get_user_model()


@pytest.fixture
def farm_roles(db):
    farm = Farm.objects.create(name="Ferme Règles", slug="ferme-regles")
    roles = provision_farm_roles(farm)
    return farm, roles


def _user_with_roles(farm, roles, username, *codes):
    user = User.objects.create_user(username=username, password="pass12345")
    primary = roles[codes[0]]
    m = FarmMembership.objects.create(
        farm=farm, user=user, role=primary, is_active=True
    )
    set_membership_roles(
        membership=m, role_objs=[roles[c] for c in codes]
    )
    return user


@pytest.mark.django_db
def test_owner_and_manager_distinct_cumulable(farm_roles):
    farm, roles = farm_roles
    owner = _user_with_roles(farm, roles, "prop1", Role.SystemCode.OWNER)
    both = _user_with_roles(
        farm, roles, "both1", Role.SystemCode.OWNER, Role.SystemCode.FARM_MANAGER
    )
    assert user_can_approve_financial(user=owner, farm=farm) is True
    assert user_has_permission(user=owner, farm=farm, code="finance.view")
    assert user_can_approve_financial(user=both, farm=farm) is True
    assert user_has_permission(user=both, farm=farm, code="animals.view")


@pytest.mark.django_db
def test_manager_assigns_to_any_worker(farm_roles):
    farm, roles = farm_roles
    manager = _user_with_roles(farm, roles, "gerant", Role.SystemCode.FARM_MANAGER)
    owner = _user_with_roles(farm, roles, "prop", Role.SystemCode.OWNER)
    worker = Employee.objects.create(farm=farm, first_name="Ouv", last_name="A")
    assert can_assign_task_to_employee(actor=manager, farm=farm, employee=worker)
    assert not can_assign_task_to_employee(actor=owner, farm=farm, employee=worker)


@pytest.mark.django_db
def test_manager_pays_a_supplier_once_the_owner_agreed(farm_roles):
    farm, roles = farm_roles
    owner = _user_with_roles(farm, roles, "prop", Role.SystemCode.OWNER)
    manager = _user_with_roles(farm, roles, "gerant", Role.SystemCode.FARM_MANAGER)
    partner = BusinessPartner.objects.create(
        farm=farm, name="Fournisseur", partner_type="SUPPLIER"
    )
    invoice = Invoice.objects.create(
        farm=farm,
        number="F-1",
        invoice_type=Invoice.InvoiceType.SUPPLIER,
        partner=partner,
        issued_at=timezone.localdate(),
        total_xof=Decimal("1000"),
        subtotal_xof=Decimal("1000"),
    )
    assert invoice_outbound_preauthorized(invoice) is False
    with pytest.raises(PermissionError):
        pay_invoice(
            invoice=invoice,
            amount_xof=Decimal("1000"),
            method="CASH",
            cash_account=None,
            user=manager,
        )
    with pytest.raises(PermissionError):
        authorize_invoice_payment(invoice=invoice, user=manager)
    authorize_invoice_payment(invoice=invoice, user=owner)
    payment = pay_invoice(
        invoice=invoice,
        amount_xof=Decimal("1000"),
        method="CASH",
        cash_account=None,
        user=manager,
    )
    assert payment.amount_xof == Decimal("1000")


@pytest.mark.django_db
def test_manager_health_act_needs_no_second_person(farm_roles):
    farm, roles = farm_roles
    manager = _user_with_roles(farm, roles, "gerant", Role.SystemCode.FARM_MANAGER)
    species, _ = Species.objects.get_or_create(
        code=Species.Code.CATTLE, defaults={"name": "Bovins"}
    )
    animal = Animal.objects.create(
        farm=farm,
        species=species,
        internal_id="A-1",
        sex="FEMALE",
        status=Animal.Status.ACTIVE,
    )
    disease = create_health_record(
        farm=farm,
        user=manager,
        data={
            "animal": animal,
            "record_type": HealthRecord.RecordType.DISEASE,
            "recorded_at": timezone.localdate(),
            "symptoms": "Fièvre",
        },
    )
    assert disease.validation_status == HealthRecord.ValidationStatus.VALIDATED
    animal.refresh_from_db()
    assert animal.status == Animal.Status.SICK
