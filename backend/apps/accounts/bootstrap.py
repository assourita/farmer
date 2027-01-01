"""Préparation de la base au démarrage (migrations, démo, administrateur)."""

from __future__ import annotations

import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management import call_command


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def lock_demo_accounts(*, keep_farm_accounts: bool = False) -> int:
    """Désactive les comptes démo qui ont encore le mot de passe publié.

    Un compte dont le mot de passe a été changé appartient à quelqu'un : on n'y
    touche pas. La désactivation est réversible et ne supprime aucune donnée.
    """
    from apps.farms.demo_seed import (
        DEMO_PASSWORD,
        DEMO_PLATFORM_ADMIN,
        DEMO_USERS,
        RETIRED_DEMO_USERNAMES,
    )

    usernames = [DEMO_PLATFORM_ADMIN, *RETIRED_DEMO_USERNAMES]
    if not keep_farm_accounts:
        usernames += [row[0] for row in DEMO_USERS]
    locked = 0
    for user in get_user_model().objects.filter(username__in=usernames, is_active=True):
        if user.check_password(DEMO_PASSWORD):
            user.is_active = False
            user.save(update_fields=["is_active"])
            locked += 1
    return locked


def ensure_platform_admin() -> str:
    """Crée l'administrateur depuis l'environnement, sans jamais en écraser un."""
    User = get_user_model()
    username = os.getenv("PLATFORM_ADMIN_USERNAME", "").strip()
    password = os.getenv("PLATFORM_ADMIN_PASSWORD", "")
    if not username or not password:
        return "absent"
    if User.objects.filter(username=username).exists():
        return "existant"
    user = User(
        username=username,
        email=os.getenv("PLATFORM_ADMIN_EMAIL", "").strip(),
        is_platform_admin=True,
        is_staff=True,
        is_superuser=True,
        must_change_password=True,
    )
    try:
        validate_password(password, user)
    except ValidationError as exc:
        return "refusé : " + " ".join(exc.messages)
    user.set_password(password)
    user.save()
    return "créé"


def _migrations_pending() -> bool:
    from django.db import connection
    from django.db.migrations.executor import MigrationExecutor

    executor = MigrationExecutor(connection)
    return bool(executor.migration_plan(executor.loader.graph.leaf_nodes()))


def _demo_ready() -> bool:
    from apps.farms.demo_seed import DEMO_FARM_SLUG, DEMO_USERS
    from apps.farms.models import FarmMembership

    names = [row[0] for row in DEMO_USERS]
    return FarmMembership.objects.filter(
        farm__slug=DEMO_FARM_SLUG,
        is_active=True,
        user__is_active=True,
        user__username__in=names,
    ).count() == len(names)


def prepare_database(log=print) -> None:
    """Passe à chaque réveil du serveur : ne touche qu'à ce qui a changé."""
    if _migrations_pending():
        call_command("migrate", interactive=False, verbosity=1)
    if settings.CACHES["default"]["BACKEND"].endswith("DatabaseCache"):
        call_command("createcachetable", verbosity=0)

    # Référentiel partagé (races du Mali) : ajouté aussi aux fermes existantes.
    from apps.species.services import ensure_default_species_and_breeds

    ensure_default_species_and_breeds()

    from apps.permissions.services import refresh_outdated_roles

    log(f"==> fermes aux droits mis à jour : {refresh_outdated_roles()}")

    seed = _flag("SEED_DEMO")
    if seed and not _demo_ready():
        from apps.farms.demo_seed import seed_demo_platform

        seed_demo_platform(with_platform_admin=settings.DEBUG)
        log("==> données démo chargées")
    if not settings.DEBUG:
        locked = lock_demo_accounts(keep_farm_accounts=seed)
        log(f"==> comptes démo désactivés : {locked}")
    log(f"==> administrateur plateforme : {ensure_platform_admin()}")
