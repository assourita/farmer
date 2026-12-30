"""Farm provisioning helpers."""

import re

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.utils.text import slugify

from apps.accounts.passwords import temporary_password
from apps.audit.services import log_action
from apps.permissions.models import Role
from apps.permissions.services import (
    provision_farm_roles as _provision_farm_roles,
    set_membership_roles,
)

from .models import FarmMembership

# Re-export for existing imports.
provision_farm_roles = _provision_farm_roles


def add_owner_as_manager(*, farm, user) -> FarmMembership:
    """
    Créateur de ferme = propriétaire + gérant (cumul sur un seul compte).

    - OWNER : supervision, comptes, abonnement et approbation des dépenses.
    - FARM_MANAGER : gestion quotidienne et saisies.
    """
    roles = provision_farm_roles(farm)
    owner_role = roles[Role.SystemCode.OWNER]
    manager_role = roles[Role.SystemCode.FARM_MANAGER]
    membership, _ = FarmMembership.objects.update_or_create(
        farm=farm,
        user=user,
        defaults={
            "role": manager_role,
            "is_active": True,
            "is_default": True,
        },
    )
    set_membership_roles(
        membership=membership, role_objs=[owner_role, manager_role]
    )
    FarmMembership.objects.filter(user=user).exclude(pk=membership.pk).update(
        is_default=False
    )
    return membership


def _free_username(first: str, last: str) -> str:
    User = get_user_model()
    base = ".".join(p for p in (slugify(first), slugify(last)) if p)[:40] or "compte"
    name, n = base, 1
    while User.objects.filter(username__iexact=name).exists():
        n += 1
        name = f"{base}{n}"
    return name


@transaction.atomic
def create_farm_account(*, farm, actor, role_codes: list[str], data) -> tuple[FarmMembership, str]:
    """Crée le compte d'un gérant ou d'un coursier ; renvoie le mot de passe provisoire."""
    User = get_user_model()

    def text(key: str, size: int = 150) -> str:
        return str(data.get(key) or "").strip()[:size]

    first, last, email, phone = (
        text("first_name"),
        text("last_name"),
        text("email", 254).lower(),
        text("phone", 32),
    )
    if not first:
        raise ValueError("Indiquez le prénom de la personne.")
    username = text("username") or _free_username(first, last)
    if not re.fullmatch(r"[\w.@+-]+", username):
        raise ValueError("L'identifiant ne doit contenir ni espace ni caractère spécial.")
    if User.objects.filter(username__iexact=username).exists():
        raise ValueError(f"L'identifiant « {username} » est déjà pris.")
    if email:
        try:
            validate_email(email)
        except ValidationError as exc:
            raise ValueError("Adresse e-mail invalide.") from exc
        if User.objects.filter(email__iexact=email).exists():
            raise ValueError("Cette adresse e-mail sert déjà à un autre compte.")
    roles = provision_farm_roles(farm)
    unknown = [code for code in role_codes if code not in roles]
    if unknown:
        raise ValueError(f"Rôle invalide : {', '.join(unknown)}")
    password = temporary_password()
    user = User(
        username=username,
        first_name=first,
        last_name=last,
        email=email,
        phone=phone,
        must_change_password=True,
    )
    user.set_password(password)
    user.save()
    role_objs = [roles[code] for code in role_codes]
    membership = FarmMembership.objects.create(
        farm=farm, user=user, role=role_objs[0], is_active=True, is_default=True
    )
    set_membership_roles(membership=membership, role_objs=role_objs)
    log_action(
        user=actor,
        farm=farm,
        action="CREATE",
        entity_type="FarmMembership",
        entity_id=str(membership.id),
        new_value={"username": username, "role_codes": role_codes, "new_account": True},
    )
    return membership, password
