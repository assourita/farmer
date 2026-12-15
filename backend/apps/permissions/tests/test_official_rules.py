import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.employees.models import Employee
from apps.employees.services import can_assign_task_to_employee
from apps.farms.models import Farm, FarmMembership
from apps.health.models import HealthRecord
from apps.health.services import create_health_record, validate_health_record
from apps.invoicing.models import Invoice
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.payments.services import invoice_outbound_preauthorized, pay_invoice, record_payment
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
    assert user_can_approve_financial(user=owner, farm=farm) is False
    assert user_has_permission(user=owner, farm=farm, code="finance.view")
    assert user_can_approve_financial(user=both, farm=farm) is True
    assert user_has_permission(user=both, farm=farm, code="animals.view")


@pytest.mark.django_db
def test_team_assign_scoped(farm_roles):
    farm, roles = farm_roles
    boss_user = _user_with_roles(
        farm, roles, "chef", Role.SystemCode.LIVESTOCK_MANAGER
    )
    boss = Employee.objects.create(
        farm=farm, first_name="Chef", last_name="Elevage", user=boss_user
    )
    worker = Employee.objects.create(
        farm=farm, first_name="Ouv", last_name="A", reports_to=boss
    )
    outsider = Employee.objects.create(
        farm=farm, first_name="Autre", last_name="B"
    )
    assert can_assign_task_to_employee(
        actor=boss_user, farm=farm, employee=worker
    )
    assert not can_assign_task_to_employee(
        actor=boss_user, farm=farm, employee=outsider
    )


@pytest.mark.django_db
def test_accountant_pays_only_authorized_invoice(farm_roles):
    farm, roles = farm_roles
    accountant = _user_with_roles(
        farm, roles, "compta", Role.SystemCode.ACCOUNTANT
    )
    manager = _user_with_roles(
        farm, roles, "gerant", Role.SystemCode.FARM_MANAGER
    )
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
            user=accountant,
        )
    invoice.payment_authorized_by = manager
    invoice.payment_authorized_at = timezone.now()
    invoice.save()
    assert invoice_outbound_preauthorized(invoice) is True
    payment = pay_invoice(
        invoice=invoice,
        amount_xof=Decimal("1000"),
        method="CASH",
        cash_account=None,
        user=accountant,
    )
    assert payment.amount_xof == Decimal("1000")


@pytest.mark.django_db
def test_worker_observation_direct_sensitive_pending(farm_roles):
    farm, roles = farm_roles
    worker = _user_with_roles(farm, roles, "ouv", Role.SystemCode.EMPLOYEE)
    vet = _user_with_roles(farm, roles, "vet", Role.SystemCode.VET)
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
    obs = create_health_record(
        farm=farm,
        user=worker,
        data={
            "animal": animal,
            "record_type": HealthRecord.RecordType.OBSERVATION,
            "recorded_at": timezone.localdate(),
            "observations": "Refuse de manger",
        },
    )
    assert obs.validation_status == HealthRecord.ValidationStatus.VALIDATED

    disease = create_health_record(
        farm=farm,
        user=worker,
        data={
            "animal": animal,
            "record_type": HealthRecord.RecordType.DISEASE,
            "recorded_at": timezone.localdate(),
            "symptoms": "Fièvre",
        },
    )
    assert disease.validation_status == HealthRecord.ValidationStatus.PENDING
    animal.refresh_from_db()
    assert animal.status == Animal.Status.ACTIVE

    validate_health_record(record=disease, user=vet)
    animal.refresh_from_db()
    assert animal.status == Animal.Status.SICK


@pytest.mark.django_db
def test_multi_role_permission_union(farm_roles):
    farm, roles = farm_roles
    user = _user_with_roles(
        farm,
        roles,
        "poly",
        Role.SystemCode.LIVESTOCK_MANAGER,
        Role.SystemCode.STOREKEEPER,
    )
    assert user_has_permission(user=user, farm=farm, code="animals.create")
    assert user_has_permission(user=user, farm=farm, code="inventory.receive")
    assert not user_can_approve_financial(user=user, farm=farm)
