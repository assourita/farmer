"""Alertes adressées à une personne ou à un profil de la ferme (application + téléphone)."""

from __future__ import annotations

import logging

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q

from apps.farms.models import FarmMembership

from .models import InAppNotification
from .push import notify_user_devices

logger = logging.getLogger(__name__)


def alert_user(*, farm, user, title: str, body: str = "", link: str = "", kind="SYSTEM") -> None:
    InAppNotification.objects.create(
        farm=farm, user=user, kind=kind, title=title[:200], body=body, link=link
    )

    def push():
        try:
            notify_user_devices(user=user, title=title, body=body, data={"link": link})
        except Exception:  # noqa: BLE001 — une alerte perdue ne bloque jamais la saisie
            logger.exception("Alerte téléphone impossible")

    transaction.on_commit(push)


def alert_role(*, farm, role_code: str, exclude=None, **message) -> None:
    ids = FarmMembership.objects.filter(
        Q(role__code=role_code) | Q(roles__code=role_code), farm=farm, is_active=True
    ).values("user_id")
    users = get_user_model().objects.filter(pk__in=ids, is_active=True)
    if exclude is not None:
        users = users.exclude(pk=exclude.pk)
    for user in users:
        alert_user(farm=farm, user=user, **message)
