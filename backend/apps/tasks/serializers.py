from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.employees.services import can_assign_task_to_employee

from .models import Task, TaskStatusHistory


class TaskSerializer(serializers.ModelSerializer):
    assigned_employee_name = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = (
            "id",
            "title",
            "description",
            "priority",
            "status",
            "due_at",
            "assigned_employee",
            "assigned_employee_name",
            "assigned_user",
            "animal",
            "batch",
            "enclosure",
            "building",
            "attachment_note",
            "completed_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "assigned_employee_name",
            "completed_at",
            "created_at",
            "updated_at",
        )

    def get_assigned_employee_name(self, obj):
        emp = obj.assigned_employee
        if not emp:
            return None
        return f"{emp.last_name} {emp.first_name}".strip()

    def validate(self, attrs):
        farm = self.context["farm"]
        request = self.context.get("request")
        employee = attrs.get("assigned_employee")
        if employee is None and self.instance is not None:
            employee = self.instance.assigned_employee
        assert_same_farm(
            employee,
            attrs.get("animal") or getattr(self.instance, "animal", None),
            attrs.get("batch") or getattr(self.instance, "batch", None),
            attrs.get("enclosure") or getattr(self.instance, "enclosure", None),
            attrs.get("building") or getattr(self.instance, "building", None),
            farm=farm,
        )
        if (
            request
            and employee
            and "assigned_employee" in attrs
            and not can_assign_task_to_employee(
                actor=request.user, farm=farm, employee=employee
            )
        ):
            raise serializers.ValidationError(
                {
                    "assigned_employee": (
                        "Vous ne pouvez affecter des tâches qu'aux membres de votre équipe."
                    )
                }
            )
        return attrs


class TaskStatusHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskStatusHistory
        fields = (
            "id",
            "task",
            "from_status",
            "to_status",
            "changed_by",
            "note",
            "created_at",
        )
        read_only_fields = fields


class TaskStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Task.Status.choices)
    note = serializers.CharField(required=False, allow_blank=True, default="")
