"""Photos des actes sanitaires : envoi direct (multipart) ou en base64 depuis la file hors ligne."""

from __future__ import annotations

import base64
import binascii
import uuid

from django.core.files.base import ContentFile

from .models import HealthPhoto, HealthRecord

MAX_BYTES = 4 * 1024 * 1024
MAX_PER_RECORD = 4


class PhotoError(ValueError):
    pass


def _extension(data: bytes) -> str:
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    raise PhotoError("Format non pris en charge : envoyez une photo JPEG, PNG ou WebP.")


def save_photo(*, record: HealthRecord, data: bytes, user=None) -> HealthPhoto:
    if len(data) > MAX_BYTES:
        raise PhotoError("Photo trop lourde (4 Mo maximum).")
    if record.photos.count() >= MAX_PER_RECORD:
        raise PhotoError(f"{MAX_PER_RECORD} photos au plus par acte.")
    ext = _extension(data)
    photo = HealthPhoto(farm=record.farm, record=record, uploaded_by=user)
    photo.image.save(f"{uuid.uuid4().hex}.{ext}", ContentFile(data), save=False)
    photo.save()
    return photo


def save_base64_photo(*, record: HealthRecord, encoded: str, user=None) -> HealthPhoto:
    if "," in encoded[:80]:
        encoded = encoded.split(",", 1)[1]
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise PhotoError("Photo illisible.") from exc
    return save_photo(record=record, data=data, user=user)
