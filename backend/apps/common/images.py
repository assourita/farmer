"""Lecture sûre des photos envoyées (multipart ou base64 depuis le téléphone)."""

from __future__ import annotations

import base64
import binascii
import uuid

from django.core.files.base import ContentFile

MAX_IMAGE_BYTES = 4 * 1024 * 1024


class ImageError(ValueError):
    pass


def image_extension(data: bytes) -> str:
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    raise ImageError("Format non pris en charge : envoyez une photo JPEG, PNG ou WebP.")


def image_file(data: bytes) -> ContentFile:
    """Fichier prêt à enregistrer, sous un nom qui ne révèle rien."""
    if len(data) > MAX_IMAGE_BYTES:
        raise ImageError("Photo trop lourde (4 Mo maximum).")
    return ContentFile(data, name=f"{uuid.uuid4().hex}.{image_extension(data)}")


def decode_base64(encoded: str) -> bytes:
    if "," in encoded[:80]:
        encoded = encoded.split(",", 1)[1]
    try:
        return base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ImageError("Photo illisible.") from exc


def image_from_request(request, field: str = "photo") -> ContentFile | None:
    """Photo facultative : fichier « photo » ou texte « photo_base64 »."""
    upload = request.FILES.get(field)
    if upload is not None:
        return image_file(upload.read(MAX_IMAGE_BYTES + 1))
    encoded = request.data.get(f"{field}_base64")
    return image_file(decode_base64(encoded)) if encoded else None
