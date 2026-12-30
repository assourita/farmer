from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import user_can_approve_financial
from apps.spending.serializers import pending_response
from apps.spending.services import prepare_spending
from apps.treasury.models import CashAccount

from .models import AttendanceRecord, Employee, PayrollDisbursement
from .payroll_services import pay_advance, pay_salary, record_attendance
from .serializers import (
    AttendanceBulkSerializer,
    AttendanceRecordSerializer,
    AttendanceWriteSerializer,
    EmployeeSerializer,
    PayrollCreateSerializer,
    PayrollDisbursementSerializer,
)


class EmployeeListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("employees.view", "employees.manage", "team.manage"),
        "POST": ("employees.manage",),
    }
    serializer_class = EmployeeSerializer
    queryset = Employee.objects.select_related("user", "role").prefetch_related(
        "roles"
    )
    filterset_fields = ("status", "job_title")
    search_fields = ("first_name", "last_name", "phone", "job_title")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_create(self, serializer):
        employee = serializer.save(farm=self.get_farm())
        log_action(
            user=self.request.user,
            farm=employee.farm,
            action="CREATE",
            entity_type="Employee",
            entity_id=str(employee.id),
            new_value={"name": str(employee)},
        )


class EmployeeDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("employees.view", "employees.manage", "team.manage"),
        "PUT": ("employees.manage",),
        "PATCH": ("employees.manage",),
    }
    serializer_class = EmployeeSerializer
    queryset = Employee.objects.select_related("user", "role").prefetch_related(
        "roles"
    )
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class AttendanceListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("employees.view", "employees.manage", "team.manage"),
        "POST": ("employees.manage",),
    }

    def get(self, request):
        farm = get_request_farm(request)
        qs = AttendanceRecord.objects.filter(farm=farm).select_related("employee")
        date_from = request.query_params.get("from")
        date_to = request.query_params.get("to")
        employee_id = request.query_params.get("employee")
        on_date = request.query_params.get("date")
        if on_date:
            qs = qs.filter(date=on_date)
        if date_from:
            qs = qs.filter(date__gte=date_from)
        if date_to:
            qs = qs.filter(date__lte=date_to)
        if employee_id:
            qs = qs.filter(employee_id=employee_id)
        serializer = AttendanceRecordSerializer(qs[:500], many=True)
        return Response({"results": serializer.data})

    def post(self, request):
        farm = get_request_farm(request)
        # Bulk: { date, items: [{ employee_id, status, notes? }] }
        if "items" in request.data:
            bulk = AttendanceBulkSerializer(data=request.data)
            bulk.is_valid(raise_exception=True)
            data = bulk.validated_data
            saved = []
            for item in data["items"]:
                emp_id = item.get("employee_id")
                status_code = item.get("status")
                if not emp_id or not status_code:
                    continue
                employee = Employee.objects.filter(id=emp_id, farm=farm).first()
                if employee is None:
                    continue
                record = record_attendance(
                    farm=farm,
                    employee=employee,
                    date=data["date"],
                    status=status_code,
                    notes=item.get("notes") or "",
                    user=request.user,
                )
                saved.append(record)
            return Response(
                {
                    "results": AttendanceRecordSerializer(saved, many=True).data,
                    "count": len(saved),
                },
                status=status.HTTP_200_OK,
            )

        write = AttendanceWriteSerializer(data=request.data)
        write.is_valid(raise_exception=True)
        data = write.validated_data
        employee = Employee.objects.filter(
            id=data["employee_id"], farm=farm
        ).first()
        if employee is None:
            return Response(
                {"detail": "Employé introuvable."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        record = record_attendance(
            farm=farm,
            employee=employee,
            date=data["date"],
            status=data["status"],
            notes=data.get("notes") or "",
            user=request.user,
        )
        return Response(
            AttendanceRecordSerializer(record).data,
            status=status.HTTP_200_OK,
        )


class PayrollListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("employees.view", "employees.manage", "finance.view", "payments.view"),
        "POST": ("employees.manage", "finance.approve", "treasury.manage"),
    }

    def get(self, request):
        farm = get_request_farm(request)
        qs = PayrollDisbursement.objects.filter(farm=farm).select_related(
            "employee", "cash_account"
        )
        kind = request.query_params.get("kind")
        employee_id = request.query_params.get("employee")
        if kind:
            qs = qs.filter(kind=kind)
        if employee_id:
            qs = qs.filter(employee_id=employee_id)
        serializer = PayrollDisbursementSerializer(qs[:200], many=True)
        return Response({"results": serializer.data})

    def post(self, request):
        farm = get_request_farm(request)
        ser = PayrollCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data

        employee = Employee.objects.filter(
            id=data["employee_id"], farm=farm
        ).first()
        if employee is None:
            return Response(
                {"detail": "Employé introuvable."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        account = CashAccount.objects.filter(
            id=data["cash_account_id"], farm=farm
        ).first()
        if account is None:
            return Response(
                {"detail": "Compte de trésorerie introuvable."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        kind = data["kind"]
        notes = data.get("notes") or ""
        if not user_can_approve_financial(user=request.user, farm=farm):
            return self._prepare(request, farm, employee, account, data)
        try:
            if kind == PayrollDisbursement.Kind.ADVANCE:
                amount = data.get("amount_xof")
                if amount is None:
                    return Response(
                        {"amount_xof": "Montant requis pour une avance."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                row = pay_advance(
                    farm=farm,
                    employee=employee,
                    amount_xof=amount,
                    cash_account=account,
                    user=request.user,
                    notes=notes,
                )
            else:
                period_start = data.get("period_start")
                period_end = data.get("period_end")
                if not period_start or not period_end:
                    return Response(
                        {
                            "detail": "period_start et period_end requis pour un salaire."
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                row = pay_salary(
                    farm=farm,
                    employee=employee,
                    cash_account=account,
                    user=request.user,
                    period_start=period_start,
                    period_end=period_end,
                    gross_xof=data.get("amount_xof"),
                    notes=notes,
                )
        except Exception as exc:  # noqa: BLE001
            from rest_framework.exceptions import APIException

            if isinstance(exc, APIException):
                raise
            return Response(
                {"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            PayrollDisbursementSerializer(row).data,
            status=status.HTTP_201_CREATED,
        )

    @staticmethod
    def _prepare(request, farm, employee, account, data):
        """Le gérant prépare la paie ; elle part quand le propriétaire approuve."""
        kind = data["kind"]
        amount = data.get("amount_xof")
        start, end = data.get("period_start"), data.get("period_end")
        error = None
        if kind == PayrollDisbursement.Kind.SALARY:
            amount = amount if amount is not None else employee.remuneration_xof
            if not start or not end:
                error = "Indiquez la période du salaire."
            elif end < start:
                error = "Période invalide."
        if amount is None:
            error = error or "Indiquez le montant."
        if error is None:
            try:
                row = prepare_spending(
                    farm=farm,
                    user=request.user,
                    amount_xof=amount,
                    cash_account=account,
                    kind=kind,
                    employee=employee,
                    label=f"{PayrollDisbursement.Kind(kind).label} · {employee}",
                    period_start=start,
                    period_end=end,
                    notes=data.get("notes") or "",
                )
            except ValueError as exc:
                error = str(exc)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        return Response(pending_response(row), status=status.HTTP_202_ACCEPTED)
