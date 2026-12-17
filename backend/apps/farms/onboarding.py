"""Création transactionnelle d'une exploitation (wizard onboard)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.text import slugify
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.services import log_action
from apps.permissions.models import Role
from apps.permissions.services import ensure_default_permissions, set_membership_roles

from .models import Farm, FarmMembership, FarmSettings, generate_farm_code
from .services import provision_farm_roles

User = get_user_model()

DEFAULT_PAYMENT_METHODS = ["CASH", "MOBILE_MONEY", "BANK", "CHECK"]

ROLE_KEYS = {
    "owner": Role.SystemCode.OWNER,
    "admin": Role.SystemCode.ADMIN,
    "manager": Role.SystemCode.FARM_MANAGER,
    "accountant": Role.SystemCode.ACCOUNTANT,
    "livestock": Role.SystemCode.LIVESTOCK_MANAGER,
}


def _unique_slug(name: str) -> str:
    base = slugify(name) or "ferme"
    slug = base
    n = 1
    while Farm.objects.filter(slug=slug).exists():
        slug = f"{base}-{n}"
        n += 1
    return slug


def _unique_code() -> str:
    for _ in range(30):
        code = generate_farm_code()
        if not Farm.objects.filter(code=code).exists():
            return code
    return f"FM-{secrets_fallback()}"


def secrets_fallback() -> str:
    import uuid

    return uuid.uuid4().hex[:8].upper()


def _dec(value):
    if value in (None, ""):
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def _int(value):
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_date(value):
    if not value:
        return date.today()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return date.today()


def _get_or_create_user(payload: dict, *, label: str) -> User:
    username = (payload.get("username") or "").strip()
    password = payload.get("password") or ""
    if not username or not password:
        raise ValueError(f"Identifiant et mot de passe requis pour « {label} ».")
    if len(password) < 8:
        raise ValueError(f"Mot de passe trop court pour « {label} » (min. 8).")

    existing = User.objects.filter(username=username).first()
    if existing:
        if not existing.is_active or not existing.check_password(password):
            raise ValueError(
                f"L’identifiant « {username} » existe déjà avec un autre mot de passe."
            )
        # Mettre à jour profil léger si vide
        updated = False
        for field, key in (
            ("first_name", "first_name"),
            ("last_name", "last_name"),
            ("email", "email"),
            ("phone", "phone"),
        ):
            val = (payload.get(key) or "").strip()
            if val and not getattr(existing, field):
                setattr(existing, field, val)
                updated = True
        if updated:
            existing.save()
        return existing

    user = User(
        username=username,
        email=(payload.get("email") or "").strip(),
        first_name=(payload.get("first_name") or "").strip(),
        last_name=(payload.get("last_name") or "").strip(),
        phone=(payload.get("phone") or "").strip(),
    )
    try:
        validate_password(password, user)
    except ValidationError as exc:
        raise ValueError(f"Mot de passe « {label} » : {' '.join(exc.messages)}") from exc
    user.set_password(password)
    user.save()
    return user


def _resolve_staff_users(staff: dict) -> dict[str, User]:
    """
    staff keys: owner (required), manager (required unless same_as_owner),
    admin / accountant / livestock optional.
    Flags: manager_same_as_owner, admin_same_as_owner, admin_same_as_manager.
    """
    if not staff or not isinstance(staff, dict):
        raise ValueError("La configuration des comptes (étape 5) est obligatoire.")

    owner_payload = staff.get("owner") or {}
    owner = _get_or_create_user(owner_payload, label="propriétaire")

    users: dict[str, User] = {"owner": owner}

    if staff.get("manager_same_as_owner"):
        users["manager"] = owner
    else:
        users["manager"] = _get_or_create_user(
            staff.get("manager") or {}, label="gérant"
        )

    if staff.get("admin_same_as_owner"):
        users["admin"] = owner
    elif staff.get("admin_same_as_manager"):
        users["admin"] = users["manager"]
    elif staff.get("admin"):
        admin_payload = staff.get("admin") or {}
        if (admin_payload.get("username") or "").strip():
            users["admin"] = _get_or_create_user(admin_payload, label="admin de ferme")

    for key, label in (
        ("accountant", "comptable"),
        ("livestock", "responsable d’élevage"),
    ):
        payload = staff.get(key) or {}
        if (payload.get("username") or "").strip():
            users[key] = _get_or_create_user(payload, label=label)

    return users


@transaction.atomic
def onboard_farm(*, payload: dict) -> dict:
    ensure_default_permissions()

    general = payload.get("general") or {}
    owner_info = payload.get("owner") or {}
    location = payload.get("location") or {}
    characteristics = payload.get("characteristics") or {}
    staff = payload.get("staff") or {}
    regional = payload.get("regional") or {}

    name = (general.get("name") or "").strip()
    if not name:
        raise ValueError("Le nom de la ferme est obligatoire.")

    exploitation_type = (general.get("exploitation_type") or Farm.ExploitationType.MIXED).upper()
    if exploitation_type not in Farm.ExploitationType.values:
        exploitation_type = Farm.ExploitationType.MIXED

    status = (general.get("status") or Farm.Status.ACTIVE).upper()
    if status not in (Farm.Status.ACTIVE, Farm.Status.SUSPENDED):
        status = Farm.Status.ACTIVE

    staff_users = _resolve_staff_users(staff)

    owner_kind = (owner_info.get("owner_kind") or Farm.OwnerKind.INDIVIDUAL).upper()
    if owner_kind not in Farm.OwnerKind.values:
        owner_kind = Farm.OwnerKind.INDIVIDUAL

    area_unit = (location.get("area_unit") or Farm.AreaUnit.HA).upper()
    if area_unit not in Farm.AreaUnit.values:
        area_unit = Farm.AreaUnit.HA

    farm = Farm.objects.create(
        name=name,
        slug=_unique_slug(name),
        code=_unique_code(),
        description=(general.get("description") or "").strip(),
        exploitation_type=exploitation_type,
        founded_at=_parse_date(general.get("founded_at")),
        status=status,
        country=(location.get("country") or "ML").upper()[:2],
        region=(location.get("region") or "").strip(),
        cercle=(location.get("cercle") or "").strip(),
        commune=(location.get("commune") or "").strip(),
        locality=(location.get("locality") or "").strip(),
        city=(location.get("commune") or location.get("city") or "").strip(),
        address=(location.get("address") or "").strip(),
        latitude=_dec(location.get("latitude")),
        longitude=_dec(location.get("longitude")),
        area_value=_dec(location.get("area_value")),
        area_unit=area_unit,
        owner_full_name=(owner_info.get("owner_full_name") or "").strip(),
        owner_phone=(owner_info.get("owner_phone") or "").strip(),
        owner_phone_secondary=(owner_info.get("owner_phone_secondary") or "").strip(),
        owner_email=(owner_info.get("owner_email") or "").strip(),
        owner_address=(owner_info.get("owner_address") or "").strip(),
        owner_kind=owner_kind,
        company_name=(owner_info.get("company_name") or "").strip(),
        legal_rep_name=(owner_info.get("legal_rep_name") or "").strip(),
        registration_number=(owner_info.get("registration_number") or "").strip(),
        tax_id=(owner_info.get("tax_id") or "").strip(),
        phone=(owner_info.get("owner_phone") or "").strip(),
        email=(owner_info.get("owner_email") or "").strip(),
        species=list(characteristics.get("species") or []),
        approx_animals=_int(characteristics.get("approx_animals")),
        buildings_total=_int(characteristics.get("buildings_total")),
        buildings_livestock=_int(characteristics.get("buildings_livestock")),
        workers_count=_int(characteristics.get("workers_count")),
        activities_primary=list(characteristics.get("activities_primary") or []),
        activities_secondary=list(characteristics.get("activities_secondary") or []),
    )

    payment_methods = regional.get("payment_methods") or DEFAULT_PAYMENT_METHODS
    FarmSettings.objects.create(
        farm=farm,
        currency=(regional.get("currency") or "XOF").upper()[:8],
        language=(regional.get("language") or "fr")[:8],
        country=(regional.get("country") or farm.country or "ML").upper()[:2],
        timezone=(regional.get("timezone") or "Africa/Bamako")[:64],
        date_format=(regional.get("date_format") or "DD/MM/YYYY")[:32],
        payment_methods=list(payment_methods),
        invoice_numbering_auto=bool(
            regional.get("invoice_numbering_auto", True)
        ),
        quote_numbering_auto=bool(regional.get("quote_numbering_auto", True)),
    )

    roles = provision_farm_roles(farm)

    # Agréger rôles par user (cumul)
    roles_by_user: dict[int, list] = defaultdict(list)
    for key, user in staff_users.items():
        code = ROLE_KEYS.get(key)
        if code and code in roles:
            roles_by_user[user.pk].append(roles[code])

    memberships = []
    primary_membership = None
    for user_pk, role_objs in roles_by_user.items():
        user = User.objects.get(pk=user_pk)
        # Priorité affichage : FARM_MANAGER > OWNER > ADMIN > autre
        priority = {
            Role.SystemCode.FARM_MANAGER: 0,
            Role.SystemCode.OWNER: 1,
            Role.SystemCode.ADMIN: 2,
        }
        role_objs_sorted = sorted(
            role_objs, key=lambda r: priority.get(r.code, 9)
        )
        primary = role_objs_sorted[0]
        is_owner_user = user.pk == staff_users["owner"].pk
        membership, _ = FarmMembership.objects.update_or_create(
            farm=farm,
            user=user,
            defaults={
                "role": primary,
                "is_active": True,
                "is_default": is_owner_user,
            },
        )
        set_membership_roles(membership=membership, role_objs=role_objs)
        memberships.append(membership)
        if is_owner_user:
            primary_membership = membership

    if primary_membership is None and memberships:
        primary_membership = memberships[0]
        primary_membership.is_default = True
        primary_membership.save(update_fields=["is_default", "updated_at"])

    # Species defaults (best-effort)
    try:
        from apps.species.services import ensure_default_species_and_breeds

        ensure_default_species_and_breeds()
    except Exception:
        pass

    login_user = staff_users["owner"]
    log_action(
        user=login_user,
        farm=farm,
        action="CREATE",
        entity_type="Farm",
        entity_id=str(farm.id),
        new_value={
            "name": farm.name,
            "code": farm.code,
            "slug": farm.slug,
            "onboard": True,
        },
    )

    refresh = RefreshToken.for_user(login_user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "farm": farm,
        "membership": primary_membership,
        "user": login_user,
    }
