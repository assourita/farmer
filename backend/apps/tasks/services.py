from django.db import transaction
from django.utils import timezone

from .models import Task, TaskStatusHistory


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
