from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.permissions.catalog import ACTIVE_ROLE_CODES
from apps.permissions.models import Role
from apps.permissions.services import actor_role_codes, can_assign_role, provision_farm_roles

from .models import AttendanceRecord, Employee, PayrollDisbursement
from .payroll_services import open_advances_total


def _parse_role_codes(data) -> list[str] | None:
    """Rôles en service demandés, ou None si la fiche n'en porte pas.

    Une fiche du personnel décrit un métier (berger, trayeur…), pas un compte.
    Les anciens codes envoyés par une version déjà installée sont ignorés.
    """
    codes = _raw_role_codes(data)
    if codes is None:
        return None
    legacy = set(Role.SystemCode.values) - ACTIVE_ROLE_CODES
    return [c for c in codes if c not in legacy] or None


def _raw_role_codes(data) -> list[str] | None:
    if "role_codes" in data:
        codes = data.get("role_codes")
        if codes is None:
            return []
        if isinstance(codes, str):
            return [c.strip() for c in codes.split(",") if c.strip()]
        return [str(c).strip() for c in codes if str(c).strip()]
    if "role_code" in data:
        single = (data.get("role_code") or "").strip()
        return [single] if single else []
    return None


class EmployeeSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    open_advances_xof = serializers.SerializerMethodField()
    role_codes = serializers.SerializerMethodField()
    role_names = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = (
            "id",
            "first_name",
            "last_name",
            "full_name",
            "phone",
            "address",
            "job_title",
            "hire_date",
            "status",
            "remuneration_xof",
            "open_advances_xof",
            "user",
            "role",
            "role_codes",
            "role_names",
            "reports_to",
            "documents_note",
            "observations",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "created_at",
            "updated_at",
            "open_advances_xof",
            "role_codes",
            "role_names",
        )

    def get_full_name(self, obj):
        return f"{obj.last_name} {obj.first_name}".strip()

    def get_open_advances_xof(self, obj):
        farm = self.context.get("farm") or obj.farm
        return str(open_advances_total(farm=farm, employee=obj))

    def get_role_codes(self, obj):
        codes = list(obj.roles.order_by("code").values_list("code", flat=True))
        if not codes and obj.role_id:
            return [obj.role.code]
        return codes

    def get_role_names(self, obj):
        names = list(obj.roles.order_by("code").values_list("name", flat=True))
        if not names and obj.role_id:
            return [obj.role.name]
        return names

    def validate(self, attrs):
        farm = self.context["farm"]
        role = attrs.get("role") or getattr(self.instance, "role", None)
        reports_to = attrs.get("reports_to")
        assert_same_farm(role, reports_to, farm=farm)
        if reports_to and self.instance and reports_to.id == self.instance.id:
            raise serializers.ValidationError(
                {"reports_to": "Un employé ne peut pas être son propre responsable."}
            )

        codes = _parse_role_codes(self.initial_data)
        if codes is None and "role" in attrs and attrs["role"] is not None:
            codes = [attrs["role"].code]
        if codes is not None:
            farm_roles = provision_farm_roles(farm)
            resolved = []
            unknown = []
            for code in codes:
                role_obj = farm_roles.get(code)
                if role_obj is None:
                    unknown.append(code)
                else:
                    resolved.append(role_obj)
            if unknown:
                raise serializers.ValidationError(
                    {"role_codes": f"Rôles inconnus : {', '.join(unknown)}"}
                )
            for role_obj in resolved:
                assert_same_farm(role_obj, farm=farm)
            self._check_governance(farm, {r.code for r in resolved})
            attrs["_role_objs"] = resolved
        return attrs

    def _check_governance(self, farm, new_codes: set[str]):
        """Seul le propriétaire donne ou retire Propriétaire ou Gérant."""
        request = self.context.get("request")
        if request is None:
            return
        actor = actor_role_codes(user=request.user, farm=farm)
        current = set()
        if self.instance is not None:
            current = {r.code for r in self.instance.roles.all()}
            if self.instance.role_id:
                current.add(self.instance.role.code)
        for code in (new_codes - current) | (current - new_codes):
            if not can_assign_role(actor, code):
                label = dict(Role.SystemCode.choices).get(code, code)
                raise serializers.ValidationError(
                    {"role_codes": f"Seul le propriétaire peut attribuer ou retirer le rôle {label}."}
                )

    def _apply_roles(self, employee, role_objs):
        employee.roles.set(role_objs)
        primary = role_objs[0] if role_objs else None
        if employee.role_id != (primary.id if primary else None):
            employee.role = primary
            employee.save(update_fields=["role", "updated_at"])

    def create(self, validated_data):
        role_objs = validated_data.pop("_role_objs", None)
        if role_objs and not validated_data.get("role"):
            validated_data["role"] = role_objs[0]
        employee = super().create(validated_data)
        if role_objs is not None:
            self._apply_roles(employee, role_objs)
        return employee

    def update(self, instance, validated_data):
        role_objs = validated_data.pop("_role_objs", None)
        if role_objs is not None and not validated_data.get("role"):
            validated_data["role"] = role_objs[0]
        employee = super().update(instance, validated_data)
        if role_objs is not None:
            self._apply_roles(employee, role_objs)
        return employee


class AttendanceRecordSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = (
            "id",
            "employee",
            "employee_name",
            "date",
            "status",
            "notes",
            "recorded_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "recorded_by", "created_at", "updated_at")

    def get_employee_name(self, obj):
        return str(obj.employee)


class AttendanceWriteSerializer(serializers.Serializer):
    employee_id = serializers.UUIDField()
    date = serializers.DateField()
    status = serializers.ChoiceField(choices=AttendanceRecord.Status.choices)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class AttendanceBulkSerializer(serializers.Serializer):
    date = serializers.DateField()
    items = serializers.ListField(
        child=serializers.DictField(), min_length=1, max_length=200
    )


class PayrollDisbursementSerializer(serializers.ModelSerializer):
    employee_name = serializers.SerializerMethodField()
    cash_account_name = serializers.CharField(
        source="cash_account.name", read_only=True
    )

    class Meta:
        model = PayrollDisbursement
        fields = (
            "id",
            "employee",
            "employee_name",
            "kind",
            "gross_xof",
            "advances_deducted_xof",
            "net_xof",
            "period_start",
            "period_end",
            "cash_account",
            "cash_account_name",
            "paid_at",
            "notes",
            "status",
            "settled_by",
            "settled_at",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_employee_name(self, obj):
        return str(obj.employee)


class PayrollCreateSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=PayrollDisbursement.Kind.choices)
    employee_id = serializers.UUIDField()
    cash_account_id = serializers.UUIDField()
    amount_xof = serializers.DecimalField(
        max_digits=14, decimal_places=0, required=False, allow_null=True
    )
    period_start = serializers.DateField(required=False, allow_null=True)
    period_end = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
