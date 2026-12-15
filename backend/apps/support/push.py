"""Envoi Expo Push (HTTPS) vers les appareils enregistrés."""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from django.utils import timezone

from .models import PushDevice

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def register_push_device(*, user, farm, token: str, platform: str = "", device_name: str = ""):
    token = (token or "").strip()
    if not token:
        raise ValueError("token requis.")
    device, _ = PushDevice.objects.update_or_create(
        user=user,
        token=token,
        defaults={
            "farm": farm,
            "platform": (platform or "")[:32],
            "device_name": (device_name or "")[:120],
            "is_active": True,
            "last_seen_at": timezone.now(),
        },
    )
    return device


def send_expo_push_messages(messages: list[dict]) -> dict:
    """POST batch vers Expo. messages: [{to, title, body, data?}, ...]."""
    if not messages:
        return {"data": []}
    req = urllib.request.Request(
        EXPO_PUSH_URL,
        data=json.dumps(messages).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Accept-Encoding": "gzip, deflate",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {"data": []}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning("Expo push failed: %s", exc)
        return {"error": str(exc), "data": []}


def notify_user_devices(*, user, title: str, body: str = "", data: dict | None = None):
    tokens = list(
        PushDevice.objects.filter(user=user, is_active=True).values_list(
            "token", flat=True
        )[:50]
    )
    if not tokens:
        return {"sent": 0}
    messages = [
        {
            "to": t,
            "title": title,
            "body": body or "",
            "sound": "default",
            "data": data or {},
        }
        for t in tokens
        if t.startswith("ExponentPushToken") or t.startswith("ExpoPushToken")
    ]
    if not messages:
        return {"sent": 0, "skipped": len(tokens)}
    result = send_expo_push_messages(messages)
    return {"sent": len(messages), "result": result}


def notify_farm_devices(*, farm, title: str, body: str = "", data: dict | None = None):
    tokens = list(
        PushDevice.objects.filter(farm=farm, is_active=True).values_list(
            "token", flat=True
        )[:80]
    )
    if not tokens:
        return {"sent": 0}
    messages = [
        {
            "to": t,
            "title": title,
            "body": body or "",
            "sound": "default",
            "data": data or {},
        }
        for t in tokens
        if t.startswith("ExponentPushToken") or t.startswith("ExpoPushToken")
    ]
    if not messages:
        return {"sent": 0, "skipped": len(tokens)}
    result = send_expo_push_messages(messages)
    return {"sent": len(messages), "result": result}
