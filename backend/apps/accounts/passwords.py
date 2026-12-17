"""Mot de passe oublié, changement et réinitialisation par un responsable."""

from __future__ import annotations

import logging
import secrets
import threading

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import EmailMessage
from django.db.models import Q
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

logger = logging.getLogger(__name__)
User = get_user_model()

# Sans caractères ambigus (0/O, 1/l/I) : le code est souvent dicté.
_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def email_enabled() -> bool:
    return bool(settings.PASSWORD_RESET_BY_EMAIL)


def temporary_password() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(12))


def _reset_message(user) -> EmailMessage:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    # Après « # » : le jeton n'est jamais envoyé au serveur web ni journalisé.
    link = f"{settings.FRONTEND_URL}/reset-password#uid={uid}&token={token}"
    minutes = settings.PASSWORD_RESET_TIMEOUT // 60
    return EmailMessage(
        subject="FARM MANAGER — nouveau mot de passe",
        body=(
            f"Bonjour {user.first_name or user.username},\n\n"
            f"Identifiant : {user.username}\n"
            "Pour choisir un nouveau mot de passe, ouvrez ce lien :\n"
            f"{link}\n\n"
            f"Il est valable {minutes} minutes et ne sert qu'une fois.\n"
            "Si vous n'avez rien demandé, ignorez ce message."
        ),
        to=[user.email],
    )


def _send(messages: list[EmailMessage]) -> None:
    for message in messages:
        try:
            message.send()
        except Exception:  # noqa: BLE001
            logger.exception("Envoi du lien de réinitialisation impossible")


def request_reset(identifier: str) -> None:
    identifier = (identifier or "").strip()
    if not identifier or not email_enabled():
        return
    users = (
        User.objects.filter(is_active=True)
        .filter(Q(username__iexact=identifier) | Q(email__iexact=identifier))
        .exclude(email="")[:5]
    )
    messages = [_reset_message(user) for user in users]
    if not messages:
        return
    if settings.EMAIL_SEND_ASYNC:
        # Réponse aussi rapide que le compte existe ou non.
        threading.Thread(target=_send, args=(messages,), daemon=True).start()
    else:
        _send(messages)


def user_from_reset_link(uid: str, token: str):
    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(uid)))
    except Exception:  # noqa: BLE001 — identifiant illisible = lien invalide
        return None
    if not user.is_active or not default_token_generator.check_token(user, token):
        return None
    return user
