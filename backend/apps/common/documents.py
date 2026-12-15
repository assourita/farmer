"""Document number helpers."""

from django.db.models import Max
from django.utils import timezone


def next_document_number(model, farm, prefix: str, field: str = "number") -> str:
    year = timezone.localdate().year
    base = f"{prefix}-{year}-"
    latest = (
        model.objects.filter(farm=farm, **{f"{field}__startswith": base})
        .aggregate(Max(field))
        .get(f"{field}__max")
    )
    if latest:
        try:
            seq = int(latest.split("-")[-1]) + 1
        except ValueError:
            seq = 1
    else:
        seq = 1
    return f"{base}{seq:05d}"
