from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from apps.employees.models import AttendanceRecord, Employee, PayrollDisbursement
from apps.farms.models import Farm, FarmMembership
from apps.permissions.models import Role
from apps.permissions.services import provision_farm_roles, set_membership_roles
from apps.treasury.models import CashAccount

User = get_user_model()


@pytest.fixture
def hr_ctx(db):
    farm = Farm.objects.create(name="Ferme RH", slug="ferme-rh")
    roles = provision_farm_roles(farm)
    manager = User.objects.create_user(username="gerant_rh", password="Passw0rd!")
    owner = User.objects.create_user(username="prop_rh", password="Passw0rd!")

    m = FarmMembership.objects.create(
        farm=farm, user=manager, role=roles[Role.SystemCode.FARM_MANAGER], is_active=True
    )
    set_membership_roles(
        membership=m, role_objs=[roles[Role.SystemCode.FARM_MANAGER]]
    )
    a = FarmMembership.objects.create(
        farm=farm, user=owner, role=roles[Role.SystemCode.OWNER], is_active=True
    )
    set_membership_roles(membership=a, role_objs=[roles[Role.SystemCode.OWNER]])

    employee = Employee.objects.create(
        farm=farm,
        first_name="Moussa",
        last_name="Diallo",
        job_title="Ouvrier",
        status=Employee.Status.ACTIVE,
        remuneration_xof=Decimal("75000"),
    )
    cash = CashAccount.objects.create(
        farm=farm,
        code="CAISSE",
        name="Caisse",
        balance_xof=Decimal("500000"),
    )

    manager_client = APIClient()
    manager_client.force_authenticate(user=manager)
    manager_client.credentials(HTTP_X_FARM_ID=str(farm.id))

    owner_client = APIClient()
    owner_client.force_authenticate(user=owner)
    owner_client.credentials(HTTP_X_FARM_ID=str(farm.id))

    return {
        "farm": farm,
        "manager": manager,
        "owner": owner,
        "employee": employee,
        "cash": cash,
        "manager_client": manager_client,
        "owner_client": owner_client,
    }


@pytest.mark.django_db
def test_attendance_upsert(hr_ctx):
    client = hr_ctx["manager_client"]
    emp = hr_ctx["employee"]
    today = date.today().isoformat()

    res = client.post(
        "/api/employees/attendance/",
        {"employee_id": str(emp.id), "date": today, "status": "PRESENT"},
        format="json",
    )
    assert res.status_code == status.HTTP_200_OK
    assert AttendanceRecord.objects.filter(employee=emp, date=today).count() == 1

    res2 = client.post(
        "/api/employees/attendance/",
        {"employee_id": str(emp.id), "date": today, "status": "ABSENT"},
        format="json",
    )
    assert res2.status_code == status.HTTP_200_OK
    assert AttendanceRecord.objects.filter(employee=emp, date=today).count() == 1
    assert AttendanceRecord.objects.get(employee=emp, date=today).status == "ABSENT"


@pytest.mark.django_db
def test_advance_then_salary_deducts(hr_ctx):
    client = hr_ctx["owner_client"]
    emp = hr_ctx["employee"]
    cash = hr_ctx["cash"]

    res_adv = client.post(
        "/api/employees/payroll/",
        {
            "kind": "ADVANCE",
            "employee_id": str(emp.id),
            "cash_account_id": str(cash.id),
            "amount_xof": "15000",
        },
        format="json",
    )
    assert res_adv.status_code == status.HTTP_201_CREATED
    cash.refresh_from_db()
    assert cash.balance_xof == Decimal("485000")

    start = date.today().replace(day=1)
    end = date.today()
    res_sal = client.post(
        "/api/employees/payroll/",
        {
            "kind": "SALARY",
            "employee_id": str(emp.id),
            "cash_account_id": str(cash.id),
            "period_start": start.isoformat(),
            "period_end": end.isoformat(),
        },
        format="json",
    )
    assert res_sal.status_code == status.HTTP_201_CREATED
    assert res_sal.data["gross_xof"] == "75000"
    assert res_sal.data["advances_deducted_xof"] == "15000"
    assert res_sal.data["net_xof"] == "60000"

    cash.refresh_from_db()
    assert cash.balance_xof == Decimal("425000")

    advance = PayrollDisbursement.objects.get(kind="ADVANCE", employee=emp)
    assert str(advance.settled_by_id) == res_sal.data["id"]
    assert advance.settled_at is not None


@pytest.mark.django_db
def test_manager_prepares_payroll_and_owner_pays(hr_ctx):
    client = hr_ctx["manager_client"]
    emp = hr_ctx["employee"]
    cash = hr_ctx["cash"]

    res = client.post(
        "/api/employees/payroll/",
        {
            "kind": "ADVANCE",
            "employee_id": str(emp.id),
            "cash_account_id": str(cash.id),
            "amount_xof": "5000",
        },
        format="json",
    )
    assert res.status_code == status.HTTP_202_ACCEPTED
    cash.refresh_from_db()
    assert cash.balance_xof == Decimal("500000")
    assert not PayrollDisbursement.objects.exists()

    url = f"/api/spending/{res.data['spending_request']['id']}/approve/"
    assert client.post(url).status_code == status.HTTP_403_FORBIDDEN
    assert hr_ctx["owner_client"].post(url).status_code == status.HTTP_200_OK
    cash.refresh_from_db()
    assert cash.balance_xof == Decimal("495000")
    assert PayrollDisbursement.objects.get().kind == "ADVANCE"

    salary = client.post(
        "/api/employees/payroll/",
        {"kind": "SALARY", "employee_id": str(emp.id), "cash_account_id": str(cash.id),
         "period_start": "2026-12-01", "period_end": "2026-12-31"},
        format="json",
    )
    assert salary.status_code == status.HTTP_202_ACCEPTED
    assert salary.data["spending_request"]["amount_xof"] == "75000"
    hr_ctx["owner_client"].post(
        f"/api/spending/{salary.data['spending_request']['id']}/approve/"
    )
    cash.refresh_from_db()
    # L'avance est déduite du salaire au moment du paiement.
    assert cash.balance_xof == Decimal("425000")


@pytest.mark.django_db
def test_employee_detail_open_advances(hr_ctx):
    client = hr_ctx["owner_client"]
    emp = hr_ctx["employee"]
    cash = hr_ctx["cash"]

    client.post(
        "/api/employees/payroll/",
        {
            "kind": "ADVANCE",
            "employee_id": str(emp.id),
            "cash_account_id": str(cash.id),
            "amount_xof": "10000",
        },
        format="json",
    )
    res = client.get(f"/api/employees/{emp.id}/")
    assert res.status_code == status.HTTP_200_OK
    assert res.data["open_advances_xof"] == "10000"
