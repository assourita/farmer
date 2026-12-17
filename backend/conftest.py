import os

import pytest

# Force SQLite for automated tests so CI/local runs without Docker.
os.environ.setdefault("USE_SQLITE", "True")


@pytest.fixture(autouse=True)
def _fast_isolated_settings(settings):
    """Compteurs de connexion remis à zéro et hachage rapide à chaque test."""
    from django.core.cache import cache

    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    settings.EMAIL_SEND_ASYNC = False
    cache.clear()
    yield
    cache.clear()
