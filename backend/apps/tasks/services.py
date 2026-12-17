from django.db import transaction
from django.utils import timezone

from apps.employees.services import can_assign_task_to_employee, employee_for_user
from apps.permissions.services import user_has_permission

from .models import Task, TaskStatusHistory


def can_update_task(*, user, farm, task: Task) -> bool:
    """
    tasks.manage → toute la ferme.
    team.manage → tâches de son équipe, les siennes et les non assignées.
    tasks.self → les siennes et les non assignées.
    """
    if task.farm_id != farm.id:
        return False
    if user_has_permission(user=user, farm=farm, code="tasks.manage"):
        return True
    can_team = user_has_permission(user=user, farm=farm, code="team.manage")
    if not can_team and not user_has_permission(
        user=user, farm=farm, code="tasks.self"
    ):
        return False
    if task.assigned_employee_id is None and task.assigned_user_id is None:
        return True
    if task.assigned_user_id == user.id:
        return True
    if task.assigned_employee_id is None:
        return False
    me = employee_for_user(farm=farm, user=user)
    if me is not None and task.assigned_employee_id == me.id:
        return True
    return can_team and can_assign_task_to_employee(
        actor=user, farm=farm, employee=task.assigned_employee
    )


@transaction.atomic
def change_task_status(*, task: Task, new_status: str, user=None, note: str = "") -> Task:
    old = task.status
    if old == new_status:
        return task

    task.status = new_status
    if new_status == Task.Status.COMPLETED:
        task.completed_at = timezone.now()
    elif old == Task.Status.COMPLETED:
        task.completed_at = None
    task.save(update_fields=["status", "completed_at", "updated_at"])

    TaskStatusHistory.objects.create(
        farm=task.farm,
        task=task,
        from_status=old,
        to_status=new_status,
        changed_by=user,
        note=note,
    )
    return task


def mark_overdue_tasks(farm) -> int:
    now = timezone.now()
    tasks = Task.objects.filter(
        farm=farm,
        status__in=[Task.Status.TODO, Task.Status.IN_PROGRESS],
        due_at__lt=now,
    )
    count = 0
    for task in tasks:
        change_task_status(task=task, new_status=Task.Status.OVERDUE, note="Auto overdue")
        count += 1
    return count
