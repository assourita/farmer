"""Protection de la connexion : comptage des échecs et limites par adresse."""

from __future__ import annotations

import hashlib
import math
import time

from django.conf import settings
from django.contrib.auth.backends import ModelBackend
from django.contrib.auth.signals import user_login_failed
from django.core.cache import cache
from django.core.exceptions import PermissionDenied
from django.dispatch import receiver
from rest_framework.permissions import BasePermission
from rest_framework.throttling import SimpleRateThrottle

WINDOW_SECONDS = 15 * 60
# Beaucoup d'abonnés mobiles partagent une même adresse : la limite par
# adresse reste large, celle par (compte, adresse) est stricte.
MAX_FAILURES_ACCOUNT_IP = 8
MAX_FAILURES_ACCOUNT = 50
MAX_FAILURES_IP = 100


def client_ip(request) -> str:
    """Adresse du client, sans faire confiance à X-Forwarded-For (falsifiable)."""
    if request is None:
        return ""
    header = settings.TRUSTED_CLIENT_IP_HEADER
    if header and request.META.get(header):
        return request.META[header].strip()
    return request.META.get("REMOTE_ADDR", "")


def _key(*parts: str) -> str:
    raw = "|".join(parts).encode()
    return "login-fail:" + hashlib.sha256(raw).hexdigest()


def _limits(username: str, ip: str) -> list[tuple[str, int]]:
    name = (username or "").strip().lower()
    return [
        (_key("account-ip", name, ip), MAX_FAILURES_ACCOUNT_IP),
        (_key("account", name), MAX_FAILURES_ACCOUNT),
        (_key("ip", ip), MAX_FAILURES_IP),
    ]


def _entry(key: str) -> tuple[int, float] | None:
    entry = cache.get(key)
    return entry if entry and entry[1] > time.time() else None


def login_wait_seconds(username: str, ip: str) -> int:
    """0 si la tentative est permise, sinon les secondes à attendre."""
    wait = 0.0
    for key, limit in _limits(username, ip):
        entry = _entry(key)
        if entry and entry[0] >= limit:
            wait = max(wait, entry[1] - time.time())
    return math.ceil(wait)


def record_login_failure(username: str, ip: str) -> None:
    for key, _limit in _limits(username, ip):
        count, expires = _entry(key) or (0, time.time() + WINDOW_SECONDS)
        cache.set(key, (count + 1, expires), timeout=max(1, int(expires - time.time())))


def clear_login_failures(username: str, ip: str) -> None:
    # Le compteur par adresse n'est pas remis à zéro : sinon un compte valide
    # suffirait pour deviner sans limite les mots de passe des autres.
    for key, _limit in _limits(username, ip)[:2]:
        cache.delete(key)


class ThrottledModelBackend(ModelBackend):
    """S'applique à l'API comme à l'administration Django."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        ip = client_ip(request)
        if username and login_wait_seconds(username, ip):
            raise PermissionDenied
        user = super().authenticate(
            request, username=username, password=password, **kwargs
        )
        if user is not None:
            clear_login_failures(username or "", ip)
        return user


@receiver(user_login_failed)
def _on_login_failed(sender, credentials, request=None, **kwargs):
    username = str(credentials.get("username") or "")
    ip = client_ip(request)
    if not login_wait_seconds(username, ip):
        record_login_failure(username, ip)


class ClientIPThrottle(SimpleRateThrottle):
    """Limite par adresse pour les points d'entrée publics."""

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": client_ip(request)}


class SignupThrottle(ClientIPThrottle):
    scope = "signup"


class PasswordResetThrottle(ClientIPThrottle):
    scope = "password_reset"


class SignupOpenOrPlatformAdmin(BasePermission):
    """Ouvrir une ferme : administrateur de la plateforme, ou inscription libre activée."""

    message = "Seul l'administrateur de la plateforme peut ouvrir une nouvelle ferme."

    def has_permission(self, request, view) -> bool:
        return settings.PUBLIC_SIGNUP or bool(
            getattr(request.user, "is_platform_admin", False)
        )
