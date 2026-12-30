"""Double authentification : code à 6 chiffres envoyé par SMS ou WhatsApp.

Le code n'est jamais stocké en clair : seul son hachage (salé par le défi) est
gardé en cache, 5 minutes, avec 5 essais au plus.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets

from django.conf import settings
from django.core import signing
from django.core.cache import cache

CODE_TTL = 5 * 60
MAX_ATTEMPTS = 5
RESEND_COOLDOWN = 30
_SALT = "farm-manager.2fa"

# Rôles invités à activer la double authentification.
SENSITIVE_ROLES = {"OWNER"}


def _hash(nonce: str, code: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode(), f"{nonce}:{code}".encode(), hashlib.sha256
    ).hexdigest()


def _cache_key(nonce: str) -> str:
    return f"2fa:{nonce}"


def mask_phone(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    return f"•• •• {digits[-4:-2]} {digits[-2:]}" if len(digits) >= 4 else ""


def _send_code(user, code: str, purpose: str) -> bool:
    from apps.notifications.services import send_message

    text = (
        f"FARM MANAGER : votre code de connexion est {code}. "
        "Il expire dans 5 minutes. Ne le communiquez à personne."
        if purpose == "login"
        else f"FARM MANAGER : code d'activation de la double authentification : {code}."
    )
    msg = send_message(
        to=user.phone,
        message=text,
        channel=user.two_factor_channel,
        kind="otp",
        user=user,
        store_body=False,
    )
    return msg.status == msg.Status.SENT


def start_challenge(user, purpose: str = "login") -> dict:
    """Crée un défi, envoie le code et renvoie de quoi le vérifier."""
    nonce = secrets.token_urlsafe(16)
    code = f"{secrets.randbelow(1_000_000):06d}"
    cache.set(
        _cache_key(nonce),
        {"user": str(user.pk), "hash": _hash(nonce, code), "tries": 0, "purpose": purpose},
        CODE_TTL,
    )
    sent = _send_code(user, code, purpose)
    challenge = signing.dumps({"n": nonce, "u": str(user.pk), "p": purpose}, salt=_SALT)
    return {
        "challenge": challenge,
        "channel": user.two_factor_channel,
        "phone_hint": mask_phone(user.phone),
        "sent": sent,
        "expires_in": CODE_TTL,
    }


class ChallengeError(Exception):
    pass


def verify_challenge(challenge: str, code: str, purpose: str = "login") -> str:
    """Renvoie l'identifiant de l'utilisateur si le code est bon."""
    try:
        data = signing.loads(challenge, salt=_SALT, max_age=CODE_TTL)
    except signing.BadSignature as exc:
        raise ChallengeError("Code expiré. Reconnectez-vous.") from exc
    if data.get("p") != purpose:
        raise ChallengeError("Code invalide.")
    key = _cache_key(data["n"])
    entry = cache.get(key)
    if not entry or entry["user"] != data["u"]:
        raise ChallengeError("Code expiré. Reconnectez-vous.")
    if entry["tries"] >= MAX_ATTEMPTS:
        cache.delete(key)
        raise ChallengeError("Trop d'essais. Reconnectez-vous pour recevoir un nouveau code.")
    clean = "".join(ch for ch in str(code) if ch.isdigit())
    if not hmac.compare_digest(entry["hash"], _hash(data["n"], clean)):
        entry["tries"] += 1
        cache.set(key, entry, CODE_TTL)
        left = MAX_ATTEMPTS - entry["tries"]
        raise ChallengeError(f"Code incorrect. Encore {left} essai(s).")
    cache.delete(key)
    return data["u"]


def resend_allowed(challenge: str) -> bool:
    key = f"2fa-resend:{hashlib.sha256(challenge.encode()).hexdigest()}"
    return cache.add(key, 1, RESEND_COOLDOWN)


def user_from_challenge(challenge: str):
    from .models import User

    try:
        data = signing.loads(challenge, salt=_SALT, max_age=CODE_TTL)
    except signing.BadSignature:
        return None, None
    return User.objects.filter(pk=data["u"], is_active=True).first(), data.get("p")


def should_suggest(user) -> bool:
    """Propriétaire d'une ferme ou administrateur plateforme sans double authentification."""
    if user.two_factor_enabled:
        return False
    if user.is_platform_admin:
        return True
    from django.db.models import Q

    from apps.farms.models import FarmMembership

    return FarmMembership.objects.filter(
        Q(role__code__in=SENSITIVE_ROLES) | Q(roles__code__in=SENSITIVE_ROLES),
        user=user,
        is_active=True,
    ).exists()
