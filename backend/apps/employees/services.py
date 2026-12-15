"""Team hierarchy helpers for supervisors."""

from apps.employees.models import Employee
from apps.permissions.services import user_has_permission


def employee_for_user(*, farm, user) -> Employee | None:
    if not user or not user.is_authenticated:
        return None
    return Employee.objects.filter(
        farm=farm, user=user, status=Employee.Status.ACTIVE
    ).first()


def subordinate_ids(*, supervisor: Employee) -> set:
    """BFS over reports_to tree."""
    found: set = set()
    frontier = list(
        Employee.objects.filter(
            farm_id=supervisor.farm_id, reports_to=supervisor
        ).values_list("id", flat=True)
    )
    while frontier:
        current = frontier.pop()
        if current in found:
            continue
        found.add(current)
        frontier.extend(
            Employee.objects.filter(
                farm_id=supervisor.farm_id, reports_to_id=current
            ).values_list("id", flat=True)
        )
    return found


def can_assign_task_to_employee(*, actor, farm, employee: Employee | None) -> bool:
    """
    tasks.manage (gérant / etc.) → toute la ferme.
    team.manage seul → uniquement subordonnés (+ soi-même).
    """
    if employee is None:
        return True
    if employee.farm_id != farm.id:
        return False
    if user_has_permission(user=actor, farm=farm, code="tasks.manage"):
        return True
    if not user_has_permission(user=actor, farm=farm, code="team.manage"):
        return False
    supervisor = employee_for_user(farm=farm, user=actor)
    if supervisor is None:
        return False
    if employee.id == supervisor.id:
        return True
    return employee.id in subordinate_ids(supervisor=supervisor)
