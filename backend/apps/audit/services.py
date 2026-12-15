from .models import AuditLog


def log_action(
    *,
    user=None,
    farm=None,
    action: str,
    entity_type: str,
    entity_id: str = "",
    old_value=None,
    new_value=None,
    metadata=None,
) -> AuditLog:
    return AuditLog.objects.create(
        user=user,
        farm=farm,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id or "",
        old_value=old_value,
        new_value=new_value,
        metadata=metadata or {},
    )
