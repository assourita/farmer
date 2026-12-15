"""Paramètres régionaux de la ferme — lecture et helpers métier."""

from __future__ import annotations

from datetime import date, datetime
from typing import Iterable

from apps.farms.models import FarmSettings
from apps.payments.models import Payment

# Alias onboarding (BANK) → code Payment.Method
_METHOD_ALIASES = {
    "BANK": Payment.Method.BANK_TRANSFER,
    "BANK_TRANSFER": Payment.Method.BANK_TRANSFER,
    "CASH": Payment.Method.CASH,
    "MOBILE_MONEY": Payment.Method.MOBILE_MONEY,
    "CHECK": Payment.Method.CHECK,
}

_CURRENCY_LABELS = {
    "XOF": "FCFA",
    "XAF": "FCFA",
    "EUR": "€",
    "USD": "$",
}

DEFAULT_PAYMENT_METHODS = ["CASH", "MOBILE_MONEY", "BANK", "CHECK"]


def get_farm_settings(farm) -> FarmSettings:
    settings, _ = FarmSettings.objects.get_or_create(
        farm=farm,
        defaults={
            "payment_methods": list(DEFAULT_PAYMENT_METHODS),
        },
    )
    return settings


def currency_code(farm) -> str:
    return (get_farm_settings(farm).currency or "XOF").upper()[:8]


def currency_label(farm_or_code) -> str:
    if hasattr(farm_or_code, "settings") or hasattr(farm_or_code, "id"):
        code = currency_code(farm_or_code)
    else:
        code = str(farm_or_code or "XOF").upper()
    return _CURRENCY_LABELS.get(code, code)


def format_farm_date(farm, value: date | datetime | None) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        from django.utils import timezone as dj_tz

        if dj_tz.is_aware(value):
            value = dj_tz.localtime(value).date()
        else:
            value = value.date()
    fmt = (get_farm_settings(farm).date_format or "DD/MM/YYYY").upper()
    if fmt == "MM/DD/YYYY":
        return value.strftime("%m/%d/%Y")
    if fmt == "YYYY-MM-DD":
        return value.isoformat()
    # DD/MM/YYYY et variantes
    return value.strftime("%d/%m/%Y")


def normalize_payment_method(raw: str) -> str:
    key = (raw or "").strip().upper()
    return _METHOD_ALIASES.get(key, key)


def allowed_payment_methods(farm) -> list[str]:
    raw = get_farm_settings(farm).payment_methods or DEFAULT_PAYMENT_METHODS
    if not isinstance(raw, list) or not raw:
        raw = DEFAULT_PAYMENT_METHODS
    out: list[str] = []
    for item in raw:
        method = normalize_payment_method(str(item))
        if method in Payment.Method.values and method not in out:
            out.append(method)
    return out or [Payment.Method.CASH]


def assert_payment_method_allowed(farm, method: str) -> str:
    normalized = normalize_payment_method(method)
    allowed = allowed_payment_methods(farm)
    if normalized not in allowed:
        raise ValueError(
            f"Mode de paiement « {method} » non autorisé pour cette ferme "
            f"(autorisés : {', '.join(allowed)})."
        )
    return normalized


def validate_payment_methods_list(methods: Iterable[str]) -> list[str]:
    out: list[str] = []
    for item in methods or []:
        method = normalize_payment_method(str(item))
        # Conserver BANK dans le stockage pour rétrocompat onboarding
        stored = "BANK" if method == Payment.Method.BANK_TRANSFER else method
        if method not in Payment.Method.values:
            raise ValueError(f"Mode de paiement inconnu : {item}")
        if stored not in out:
            out.append(stored)
    return out
