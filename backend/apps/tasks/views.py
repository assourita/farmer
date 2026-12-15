from rest_framework import generics, status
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
from .services import change_task_status, mark_overdue_tasks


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
    filterset_fields = ("status", "priority", "assigned_employee", "animal")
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
        return super().get_queryset()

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
    serializer_class = TaskSerializer
    queryset = Task.objects.select_related(
        "assigned_employee", "animal", "batch", "enclosure", "building"
    )
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class TaskStatusUpdateView(APIView):
    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            task = Task.objects.get(id=id, farm=farm)
        except Task.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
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
    serializer_class = TaskStatusHistorySerializer
    queryset = TaskStatusHistory.objects.select_related("task", "changed_by")
    filterset_fields = ("task",)
