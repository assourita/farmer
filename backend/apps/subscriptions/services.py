"""SaaS access rules. Lifetime licenses are never auto-suspended by subscription expiry."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.audit.services import log_action
from apps.farms.models import Farm
from apps.farms.services import add_owner_as_manager

from .models import License, Subscription, SubscriptionPayment, SubscriptionPlan


def farm_has_active_lifetime_license(farm: Farm) -> bool:
    try:
        license_obj = farm.license
    except License.DoesNotExist:
        return bool(farm.has_lifetime_license)
    return (
        license_obj.license_type == License.LicenseType.LIFETIME
        and license_obj.status == License.Status.ACTIVE
    )


def evaluate_subscription_status(subscription: Subscription, *, now=None) -> str:
    """Return the status that should apply for a non-lifetime subscription."""
    now = now or timezone.now()
    if subscription.status == Subscription.Status.CANCELLED:
        return Subscription.Status.CANCELLED

    if now <= subscription.ends_at:
        return Subscription.Status.ACTIVE

    grace_end = subscription.grace_ends_at
    if grace_end is None and subscription.plan_id:
        grace_end = subscription.ends_at + timedelta(
            days=subscription.plan.grace_period_days
        )
    if grace_end and now <= grace_end:
        return Subscription.Status.GRACE

    return Subscription.Status.EXPIRED


@transaction.atomic
def refresh_subscription_status(subscription: Subscription, *, now=None) -> Subscription:
    """
    Update subscription (and farm) status from dates.
    Never applies to farms with an active LIFETIME license.
    """
    now = now or timezone.now()
    farm = subscription.farm

    if farm_has_active_lifetime_license(farm):
        # Lifetime wins: do not suspend the farm for subscription reasons.
        return subscription

    new_status = evaluate_subscription_status(subscription, now=now)
    if subscription.status != new_status:
        old = subscription.status
        subscription.status = new_status
        subscription.save(update_fields=["status", "updated_at"])
        log_action(
            farm=farm,
            action="SUBSCRIPTION_STATUS",
            entity_type="Subscription",
            entity_id=str(subscription.id),
            old_value={"status": old},
            new_value={"status": new_status},
        )

    if new_status in {
        Subscription.Status.EXPIRED,
        Subscription.Status.SUSPENDED,
    }:
        if farm.status == Farm.Status.ACTIVE and not farm_has_active_lifetime_license(
            farm
        ):
            farm.status = Farm.Status.SUSPENDED
            farm.save(update_fields=["status", "updated_at"])
            log_action(
                farm=farm,
                action="SUSPEND",
                entity_type="Farm",
                entity_id=str(farm.id),
                new_value={"reason": "subscription_expired"},
            )
    elif new_status in {
        Subscription.Status.ACTIVE,
        Subscription.Status.GRACE,
        Subscription.Status.TRIALING,
    }:
        if farm.status == Farm.Status.SUSPENDED:
            farm.status = Farm.Status.ACTIVE
            farm.save(update_fields=["status", "updated_at"])

    # Keep linked license in sync when present.
    try:
        license_obj = farm.license
    except License.DoesNotExist:
        license_obj = None

    if license_obj and license_obj.license_type != License.LicenseType.LIFETIME:
        if new_status in {
            Subscription.Status.ACTIVE,
            Subscription.Status.GRACE,
            Subscription.Status.TRIALING,
        }:
            license_obj.status = License.Status.ACTIVE
            license_obj.ends_at = subscription.grace_ends_at or subscription.ends_at
        elif new_status == Subscription.Status.SUSPENDED:
            license_obj.status = License.Status.SUSPENDED
        else:
            license_obj.status = License.Status.EXPIRED
        license_obj.save()

    return subscription


def farm_has_saas_access(farm: Farm, *, now=None) -> bool:
    """Whether the farm workspace may be used."""
    now = now or timezone.now()

    if farm.status == Farm.Status.ARCHIVED:
        return False

    if farm_has_active_lifetime_license(farm):
        return True

    try:
        license_obj = farm.license
    except License.DoesNotExist:
        license_obj = None

    if license_obj:
        if license_obj.status != License.Status.ACTIVE:
            return False
        if license_obj.ends_at and now > license_obj.ends_at:
            return False
        if license_obj.license_type in {
            License.LicenseType.TRIAL,
            License.LicenseType.CUSTOM,
            License.LicenseType.SUBSCRIPTION,
        }:
            # Subscription farms: also check live subscription if any.
            pass

    latest = (
        farm.subscriptions.exclude(status=Subscription.Status.CANCELLED)
        .order_by("-starts_at")
        .first()
    )
    if latest is None:
        # No subscription and no lifetime → allow only if license still active open.
        if license_obj and license_obj.status == License.Status.ACTIVE:
            if license_obj.ends_at is None or now <= license_obj.ends_at:
                return True
        return farm.status == Farm.Status.ACTIVE and license_obj is not None

    refresh_subscription_status(latest, now=now)
    latest.refresh_from_db()
    return latest.status in {
        Subscription.Status.ACTIVE,
        Subscription.Status.GRACE,
        Subscription.Status.TRIALING,
    }


@transaction.atomic
def grant_lifetime_license(*, farm: Farm, user=None, notes: str = "") -> License:
    license_obj, created = License.objects.update_or_create(
        farm=farm,
        defaults={
            "license_type": License.LicenseType.LIFETIME,
            "status": License.Status.ACTIVE,
            "starts_at": timezone.now(),
            "ends_at": None,
            "notes": notes
            or "Licence permanente — paiement unique, sans renouvellement.",
            "activated_by": user,
        },
    )
    farm.has_lifetime_license = True
    if farm.status == Farm.Status.SUSPENDED:
        farm.status = Farm.Status.ACTIVE
    farm.save(update_fields=["has_lifetime_license", "status", "updated_at"])
    log_action(
        user=user,
        farm=farm,
        action="LICENSE_LIFETIME",
        entity_type="License",
        entity_id=str(license_obj.id),
        new_value={"license_type": "LIFETIME", "created": created},
    )
    return license_obj


@transaction.atomic
def create_subscription_for_farm(
    *,
    farm: Farm,
    plan: SubscriptionPlan,
    starts_at=None,
    duration_days: int | None = None,
    user=None,
) -> Subscription:
    if farm_has_active_lifetime_license(farm):
        raise ValueError(
            "Cette ferme dispose d'une licence LIFETIME : "
            "ne pas lui imposer un abonnement commercial."
        )

    starts_at = starts_at or timezone.now()
    if duration_days is None:
        duration_days = 365 if plan.billing_period == SubscriptionPlan.BillingPeriod.YEARLY else 30
    ends_at = starts_at + timedelta(days=duration_days)
    grace_ends_at = ends_at + timedelta(days=plan.grace_period_days)

    subscription = Subscription.objects.create(
        farm=farm,
        plan=plan,
        status=Subscription.Status.ACTIVE,
        starts_at=starts_at,
        ends_at=ends_at,
        grace_ends_at=grace_ends_at,
    )
    License.objects.update_or_create(
        farm=farm,
        defaults={
            "license_type": License.LicenseType.SUBSCRIPTION,
            "status": License.Status.ACTIVE,
            "starts_at": starts_at,
            "ends_at": ends_at,
            "activated_by": user,
            "notes": f"Abonnement {plan.code}",
        },
    )
    farm.has_lifetime_license = False
    farm.status = Farm.Status.ACTIVE
    farm.save(update_fields=["has_lifetime_license", "status", "updated_at"])
    log_action(
        user=user,
        farm=farm,
        action="CREATE",
        entity_type="Subscription",
        entity_id=str(subscription.id),
        new_value={"plan": plan.code, "ends_at": ends_at.isoformat()},
    )
    return subscription


@transaction.atomic
def record_subscription_payment(
    *,
    farm: Farm,
    amount_xof: Decimal,
    method: str = SubscriptionPayment.Method.CASH,
    subscription: Subscription | None = None,
    plan: SubscriptionPlan | None = None,
    reference: str = "",
    notes: str = "",
    user=None,
    paid_at=None,
) -> SubscriptionPayment:
    payment = SubscriptionPayment.objects.create(
        farm=farm,
        subscription=subscription,
        plan=plan or (subscription.plan if subscription else None),
        amount_xof=amount_xof,
        method=method,
        status=SubscriptionPayment.Status.CONFIRMED,
        paid_at=paid_at or timezone.now(),
        reference=reference,
        notes=notes,
        recorded_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="PAYMENT",
        entity_type="SubscriptionPayment",
        entity_id=str(payment.id),
        new_value={"amount_xof": str(amount_xof), "method": method},
    )
    return payment


@transaction.atomic
def suspend_subscription(*, subscription: Subscription, user=None, reason: str = "") -> Subscription:
    farm = subscription.farm
    if farm_has_active_lifetime_license(farm):
        raise ValueError("Impossible de suspendre via abonnement une ferme LIFETIME.")

    old = subscription.status
    subscription.status = Subscription.Status.SUSPENDED
    subscription.save(update_fields=["status", "updated_at"])
    farm.status = Farm.Status.SUSPENDED
    farm.save(update_fields=["status", "updated_at"])
    log_action(
        user=user,
        farm=farm,
        action="SUSPEND",
        entity_type="Subscription",
        entity_id=str(subscription.id),
        old_value={"status": old},
        new_value={"status": "SUSPENDED", "reason": reason},
    )
    return subscription


@transaction.atomic
def reactivate_subscription(
    *, subscription: Subscription, extend_days: int = 30, user=None
) -> Subscription:
    farm = subscription.farm
    now = timezone.now()
    subscription.status = Subscription.Status.ACTIVE
    subscription.starts_at = now
    subscription.ends_at = now + timedelta(days=extend_days)
    subscription.grace_ends_at = subscription.ends_at + timedelta(
        days=subscription.plan.grace_period_days
    )
    subscription.cancelled_at = None
    subscription.save()
    farm.status = Farm.Status.ACTIVE
    farm.save(update_fields=["status", "updated_at"])
    try:
        license_obj = farm.license
        if license_obj.license_type != License.LicenseType.LIFETIME:
            license_obj.status = License.Status.ACTIVE
            license_obj.ends_at = subscription.ends_at
            license_obj.save()
    except License.DoesNotExist:
        pass
    log_action(
        user=user,
        farm=farm,
        action="REACTIVATE",
        entity_type="Subscription",
        entity_id=str(subscription.id),
        new_value={"ends_at": subscription.ends_at.isoformat()},
    )
    return subscription


def ensure_default_plans() -> dict[str, SubscriptionPlan]:
    """Seed configurable plans — amounts live in DB, not in code paths."""
    defaults = [
        ("discovery", "Découverte", SubscriptionPlan.BillingPeriod.MONTHLY, 0, 14, 0, "Pour essayer la plateforme"),
        ("basic", "Basic", SubscriptionPlan.BillingPeriod.MONTHLY, 15000, 7, 10, "Pour une petite ferme"),
        ("standard", "Standard", SubscriptionPlan.BillingPeriod.MONTHLY, 35000, 7, 20, "Pour une ferme avec plusieurs activités"),
        ("premium", "Premium", SubscriptionPlan.BillingPeriod.MONTHLY, 75000, 14, 30, "Pour une grande ferme ou plusieurs sites"),
        ("custom", "Personnalisée", SubscriptionPlan.BillingPeriod.CUSTOM, 0, 7, 40, "Conditions à convenir"),
    ]
    plans = {}
    for code, name, period, price, grace, order, description in defaults:
        # Un prix changé par l'administrateur n'est jamais remis à sa valeur de départ.
        plan, _ = SubscriptionPlan.objects.get_or_create(
            code=code,
            defaults={
                "name": name,
                "billing_period": period,
                "price_xof": Decimal(price),
                "grace_period_days": grace,
                "is_active": True,
                "sort_order": order,
                "description": description,
            },
        )
        plans[code] = plan
    return plans


@transaction.atomic
def bootstrap_family_farm(
    *,
    owner,
    farm_name: str = "Ferme Familiale Diallo",
    city: str = "Bamako",
    region: str = "Bamako",
) -> tuple[Farm, License]:
    """Create or update the family farm with a permanent LIFETIME license."""
    slug = slugify(farm_name) or "ferme-familiale"
    farm, created = Farm.objects.get_or_create(
        slug=slug,
        defaults={
            "name": farm_name,
            "city": city,
            "region": region,
            "manager_name": owner.get_full_name() or owner.username,
            "status": Farm.Status.ACTIVE,
            "has_lifetime_license": True,
            "description": "Exploitation familiale — licence permanente (paiement unique).",
        },
    )
    if not created:
        farm.has_lifetime_license = True
        farm.status = Farm.Status.ACTIVE
        farm.save(update_fields=["has_lifetime_license", "status", "updated_at"])

    add_owner_as_manager(farm=farm, user=owner)
    license_obj = grant_lifetime_license(
        farm=farm,
        user=owner,
        notes="Accord commercial : un seul paiement initial, aucun abonnement récurrent.",
    )
    return farm, license_obj


PERIOD_DAYS = {
    SubscriptionPlan.BillingPeriod.MONTHLY: 30,
    SubscriptionPlan.BillingPeriod.YEARLY: 365,
}


def current_subscription(farm: Farm) -> Subscription | None:
    return (
        farm.subscriptions.select_related("plan")
        .exclude(status=Subscription.Status.CANCELLED)
        .order_by("-ends_at")
        .first()
    )


@transaction.atomic
def request_renewal(
    *, farm: Farm, user, plan: SubscriptionPlan, periods: int, method: str, reference: str = ""
) -> SubscriptionPayment:
    """Le propriétaire déclare son paiement ; la plateforme le confirme."""
    if farm_has_active_lifetime_license(farm):
        raise ValueError("Votre ferme a une licence permanente : rien à payer.")
    if not plan.is_active or plan.billing_period not in PERIOD_DAYS:
        raise ValueError("Cette formule n'est pas proposée en ligne.")
    if farm.subscription_payments.filter(status=SubscriptionPayment.Status.PENDING).exists():
        raise ValueError("Une demande est déjà en attente de confirmation.")
    reference = reference.strip()[:120]
    if method != SubscriptionPayment.Method.CASH and plan.price_xof and not reference:
        raise ValueError("Indiquez la référence du paiement.")
    payment = SubscriptionPayment.objects.create(
        farm=farm,
        plan=plan,
        amount_xof=plan.price_xof * periods,
        duration_days=PERIOD_DAYS[plan.billing_period] * periods,
        method=method,
        reference=reference,
        status=SubscriptionPayment.Status.PENDING,
        recorded_by=user,
    )
    log_action(
        user=user,
        farm=farm,
        action="SUBMIT",
        entity_type="SubscriptionPayment",
        entity_id=str(payment.id),
        new_value={"plan": plan.code, "amount_xof": str(payment.amount_xof)},
    )
    return payment


@transaction.atomic
def decide_payment(*, payment_id, user, accept: bool, note: str = "") -> SubscriptionPayment:
    """L'administrateur de la plateforme confirme ou refuse un paiement déclaré."""
    payment = SubscriptionPayment.objects.select_for_update().get(pk=payment_id)
    if payment.status != SubscriptionPayment.Status.PENDING:
        raise ValueError("Ce paiement a déjà été traité.")
    if accept:
        current = current_subscription(payment.farm)
        now = timezone.now()
        # Un renouvellement anticipé s'ajoute à la période en cours.
        ends = current.ends_at if current and current.ends_at > now else now
        remaining = ends - now
        payment.subscription = create_subscription_for_farm(
            farm=payment.farm,
            plan=payment.plan,
            starts_at=now,
            duration_days=(payment.duration_days or 30) + remaining.days,
            user=user,
        )
        if current:
            current.status = Subscription.Status.CANCELLED
            current.cancelled_at = now
            current.notes = f"{current.notes}\nRemplacé par un renouvellement.".strip()
            current.save(update_fields=["status", "cancelled_at", "notes", "updated_at"])
        payment.status = SubscriptionPayment.Status.CONFIRMED
        payment.paid_at = now
    else:
        payment.status = SubscriptionPayment.Status.FAILED
        payment.notes = note.strip()
    payment.save()
    log_action(
        user=user,
        farm=payment.farm,
        action="APPROVE" if accept else "REJECT",
        entity_type="SubscriptionPayment",
        entity_id=str(payment.id),
        new_value={"status": payment.status, "note": note},
    )
    return payment
