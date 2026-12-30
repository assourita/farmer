"""Photos des actes sanitaires : envoi direct (multipart) ou en base64 depuis la file hors ligne."""

from __future__ import annotations

from apps.common.images import ImageError as PhotoError
from apps.common.images import decode_base64, image_file

from .models import HealthPhoto, HealthRecord

MAX_PER_RECORD = 4


def save_photo(*, record: HealthRecord, data: bytes, user=None) -> HealthPhoto:
    if record.photos.count() >= MAX_PER_RECORD:
        raise PhotoError(f"{MAX_PER_RECORD} photos au plus par acte.")
    content = image_file(data)
    photo = HealthPhoto(farm=record.farm, record=record, uploaded_by=user)
    photo.image.save(content.name, content, save=False)
    photo.save()
    return photo


def save_base64_photo(*, record: HealthRecord, encoded: str, user=None) -> HealthPhoto:
    return save_photo(record=record, data=decode_base64(encoded), user=user)
