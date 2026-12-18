from django.db.models import Q
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .models import Task, TaskStatusHistory
from .serializers import (
    TaskSerializer,
    TaskStatusHistorySerializer,
    TaskStatusUpdateSerializer,
)
from .services import can_update_task, change_task_status, mark_overdue_tasks

TASK_FORBIDDEN = "Cette tâche ne vous est pas assignée."


class TaskListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("tasks.view", "tasks.manage", "tasks.self", "team.manage"),
        "POST": ("tasks.manage", "team.manage", "tasks.self"),
    }
    serializer_class = TaskSerializer
    queryset = Task.objects.select_related(
        "assigned_employee", "animal", "batch", "enclosure", "building"
    )
    filterset_fields = {
        "status": ["exact"],
        "priority": ["exact"],
        "assigned_employee": ["exact"],
        "animal": ["exact"],
        "due_at": ["gte", "lt"],
        "completed_at": ["gte"],
    }
    search_fields = ("title", "description")
    ordering_fields = ("due_at", "priority", "created_at")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        ctx["request"] = self.request
        return ctx

    def get_queryset(self):
        farm = self.get_farm()
        mark_overdue_tasks(farm)
        tasks = super().get_queryset()
        if self.request.query_params.get("mine") == "1":
            # Mes tâches et celles que personne n'a encore : comme can_update_task.
            user = self.request.user
            tasks = tasks.filter(
                Q(assigned_user=user)
                | Q(assigned_employee__user=user)
                | Q(assigned_user=None, assigned_employee=None)
            )
        return tasks

    def perform_create(self, serializer):
        task = serializer.save(farm=self.get_farm(), created_by=self.request.user)
        TaskStatusHistory.objects.create(
            farm=task.farm,
            task=task,
            from_status="",
            to_status=task.status,
            changed_by=self.request.user,
            note="Création",
        )
        log_action(
            user=self.request.user,
            farm=task.farm,
            action="CREATE",
            entity_type="Task",
            entity_id=str(task.id),
            new_value={"title": task.title},
        )


class TaskDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("tasks.view", "tasks.manage", "tasks.self", "team.manage"),
        "PUT": ("tasks.manage", "team.manage"),
        "PATCH": ("tasks.manage", "team.manage"),
    }
    serializer_class = TaskSerializer
    queryset = Task.objects.select_related(
        "assigned_employee", "animal", "batch", "enclosure", "building"
    )
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_update(self, serializer):
        if not can_update_task(
            user=self.request.user, farm=self.get_farm(), task=serializer.instance
        ):
            raise PermissionDenied(TASK_FORBIDDEN)
        serializer.save()


class TaskStatusUpdateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("tasks.manage", "team.manage", "tasks.self")

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            task = Task.objects.get(id=id, farm=farm)
        except Task.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if not can_update_task(user=request.user, farm=farm, task=task):
            raise PermissionDenied(TASK_FORBIDDEN)
        serializer = TaskStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = change_task_status(
            task=task,
            new_status=serializer.validated_data["status"],
            user=request.user,
            note=serializer.validated_data.get("note", ""),
        )
        log_action(
            user=request.user,
            farm=farm,
            action="STATUS_CHANGE",
            entity_type="Task",
            entity_id=str(task.id),
            new_value={"status": task.status},
        )
        return Response(TaskSerializer(task, context={"farm": farm}).data)


class TaskHistoryListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("tasks.view", "tasks.manage", "tasks.self", "team.manage")
    serializer_class = TaskStatusHistorySerializer
    queryset = TaskStatusHistory.objects.select_related("task", "changed_by")
    filterset_fields = ("task",)
