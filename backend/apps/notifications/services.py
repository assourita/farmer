from __future__ import annotations

import logging

from .backends import MessagingError, get_backend, normalize_phone
from .models import OutboundMessage

logger = logging.getLogger("apps.notifications")


def send_message(
    *,
    to: str,
    message: str,
    channel: str = OutboundMessage.Channel.WHATSAPP,
    kind: str,
    farm=None,
    reference: str = "",
    user=None,
    store_body: bool = True,
) -> OutboundMessage:
    """Envoie un message et le trace. Ne lève jamais : regarder ``status``."""
    phone = normalize_phone(to)
    backend = get_backend()
    status, error = OutboundMessage.Status.SENT, ""
    if not phone:
        status, error = OutboundMessage.Status.FAILED, "Numéro manquant"
    else:
        try:
            backend.send(phone, message, channel)
        except (MessagingError, OSError) as exc:
            logger.exception("Envoi %s impossible", kind)
            status, error = OutboundMessage.Status.FAILED, str(exc)[:250]
    return OutboundMessage.objects.create(
        farm=farm,
        channel=channel,
        to=phone,
        kind=kind,
        reference=reference,
        body=message if store_body else "",
        status=status,
        provider=getattr(backend, "name", ""),
        error=error,
        created_by=user if getattr(user, "is_authenticated", False) else None,
    )
