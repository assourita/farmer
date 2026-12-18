"""Envoi de SMS et de messages WhatsApp.

Le fournisseur se choisit par variables d'environnement :

- ``MESSAGING_BACKEND=console`` (défaut) : écrit le message dans les journaux.
- ``MESSAGING_BACKEND=whatsapp_cloud`` : API WhatsApp Cloud de Meta
  (``WHATSAPP_TOKEN``, ``WHATSAPP_PHONE_NUMBER_ID``). Les SMS passent alors par
  ``SMS_HTTP_URL`` s'il est défini.
- ``MESSAGING_BACKEND=http`` : passerelle SMS / WhatsApp générique qui reçoit un
  POST JSON ``{"to", "message", "channel"}`` sur ``SMS_HTTP_URL`` avec l'en-tête
  ``Authorization: Bearer $SMS_HTTP_TOKEN``.
"""

from __future__ import annotations

import json
import logging
import os
import urllib.request
from dataclasses import dataclass

logger = logging.getLogger("apps.notifications")

# Dernier message par destinataire : utile aux tests et au mode démo.
console_outbox: list[dict] = []


class MessagingError(Exception):
    pass


@dataclass
class SendResult:
    provider: str
    ok: bool
    error: str = ""


def normalize_phone(raw: str, default_country: str | None = None) -> str:
    """+223 76 12 34 56 → 22376123456 (format international sans +)."""
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if not digits:
        return ""
    if raw.strip().startswith("00"):
        digits = digits[2:]
    country = default_country or os.getenv("DEFAULT_PHONE_COUNTRY_CODE", "223")
    if len(digits) == 8:  # numéro local malien
        digits = country + digits
    return digits


def _post_json(url: str, payload: dict, token: str) -> None:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    timeout = float(os.getenv("MESSAGING_TIMEOUT", "10"))
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        if resp.status >= 300:
            raise MessagingError(f"HTTP {resp.status}")


class ConsoleBackend:
    name = "console"

    def send(self, to: str, message: str, channel: str) -> SendResult:
        console_outbox.append({"to": to, "message": message, "channel": channel})
        del console_outbox[:-50]
        logger.warning("[%s → %s] %s", channel, to, message)
        return SendResult(self.name, True)


class HttpGatewayBackend:
    name = "http"

    def send(self, to: str, message: str, channel: str) -> SendResult:
        url = os.getenv("SMS_HTTP_URL", "")
        if not url:
            raise MessagingError("SMS_HTTP_URL manquant")
        _post_json(
            url,
            {"to": to, "message": message, "channel": channel},
            os.getenv("SMS_HTTP_TOKEN", ""),
        )
        return SendResult(self.name, True)


class WhatsAppCloudBackend:
    name = "whatsapp_cloud"

    def send(self, to: str, message: str, channel: str) -> SendResult:
        if channel != "WHATSAPP":
            if os.getenv("SMS_HTTP_URL"):
                return HttpGatewayBackend().send(to, message, channel)
            raise MessagingError("Aucune passerelle SMS configurée")
        token = os.getenv("WHATSAPP_TOKEN", "")
        phone_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
        if not token or not phone_id:
            raise MessagingError("WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID manquant")
        version = os.getenv("WHATSAPP_API_VERSION", "v21.0")
        _post_json(
            f"https://graph.facebook.com/{version}/{phone_id}/messages",
            {
                "messaging_product": "whatsapp",
                "to": to,
                "type": "text",
                "text": {"body": message, "preview_url": True},
            },
            token,
        )
        return SendResult(self.name, True)


BACKENDS = {
    "console": ConsoleBackend,
    "http": HttpGatewayBackend,
    "whatsapp_cloud": WhatsAppCloudBackend,
}


def get_backend():
    name = os.getenv("MESSAGING_BACKEND", "console").strip() or "console"
    try:
        return BACKENDS[name]()
    except KeyError as exc:
        raise MessagingError(f"MESSAGING_BACKEND inconnu : {name}") from exc


def is_live() -> bool:
    """Vrai si un fournisseur réel est configuré (sinon : mode démo console)."""
    return os.getenv("MESSAGING_BACKEND", "console").strip() not in {"", "console"}
