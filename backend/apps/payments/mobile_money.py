"""Paiement Mobile Money en ligne : Orange Money, Wave, Moov Money.

Choix du fournisseur réel par variables d'environnement (aucune clé n'est
stockée dans le code) :

- ``MOBILE_MONEY_BACKEND=sandbox`` (défaut) : bac à sable intégré. Le lien de
  paiement ouvre une page de simulation (payer / refuser) servie par l'API.
- ``WAVE_API_KEY`` + ``WAVE_WEBHOOK_SECRET`` : API Checkout de Wave.
- ``ORANGE_MONEY_CLIENT_ID`` / ``ORANGE_MONEY_CLIENT_SECRET`` /
  ``ORANGE_MONEY_MERCHANT_KEY`` (+ ``ORANGE_MONEY_COUNTRY``, ex. ``ml``) :
  Orange Money Web Payment.
- ``MOOV_MONEY_API_URL`` / ``MOOV_MONEY_API_KEY`` / ``MOOV_MONEY_WEBHOOK_SECRET`` :
  agrégateur ou passerelle Moov (format JSON générique, à ajuster au contrat).

Les intégrations réelles suivent la documentation publique des opérateurs et
doivent être validées avec les identifiants marchands avant la mise en ligne.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.utils import timezone

from .models import Payment, PaymentIntent

INTENT_TTL = timedelta(minutes=30)
SANDBOX_SALT = "farm-manager.mm-sandbox"


class MobileMoneyError(Exception):
    pass


@dataclass
class Checkout:
    reference: str
    url: str


def _api_base() -> str:
    from apps.notifications.messages import api_base_url

    return api_base_url()


def _frontend() -> str:
    return getattr(settings, "FRONTEND_URL", "").rstrip("/")


def _http_json(url: str, payload: dict | None, headers: dict, method: str = "POST") -> dict:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data, method=method,
        headers={"Content-Type": "application/json", "Accept": "application/json", **headers},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
            body = resp.read().decode() or "{}"
    except OSError as exc:
        raise MobileMoneyError(f"Opérateur injoignable : {exc}") from exc
    return json.loads(body)


# --- Fournisseurs ------------------------------------------------------------


class SandboxProvider:
    name = "sandbox"

    def create_checkout(self, intent: PaymentIntent) -> Checkout:
        ref = f"SBX-{intent.id.hex[:12].upper()}"
        token = signing.dumps({"i": str(intent.id)}, salt=SANDBOX_SALT)
        return Checkout(ref, f"{_api_base()}/api/payments/online/sandbox/{token}/")

    def verify_webhook(self, request) -> dict:
        raise MobileMoneyError("Le bac à sable n'utilise pas de webhook.")


class WaveProvider:
    """https://docs.wave.com/checkout — sessions de paiement + webhook signé."""

    name = "wave"
    api = "https://api.wave.com/v1"

    def _key(self) -> str:
        key = os.getenv("WAVE_API_KEY", "")
        if not key:
            raise MobileMoneyError("WAVE_API_KEY manquant.")
        return key

    def create_checkout(self, intent: PaymentIntent) -> Checkout:
        back = f"{_frontend()}/paiement-en-ligne/{intent.id}"
        res = _http_json(
            f"{self.api}/checkout/sessions",
            {
                "amount": str(int(intent.amount_xof)),
                "currency": "XOF",
                "client_reference": str(intent.id),
                "success_url": f"{back}?etat=ok",
                "error_url": f"{back}?etat=erreur",
            },
            {"Authorization": f"Bearer {self._key()}"},
        )
        return Checkout(res["id"], res["wave_launch_url"])

    def verify_webhook(self, request) -> dict:
        secret = os.getenv("WAVE_WEBHOOK_SECRET", "")
        header = request.headers.get("Wave-Signature", "")
        parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
        body = request.body.decode()
        expected = hmac.new(secret.encode(), (parts.get("t", "") + body).encode(), hashlib.sha256).hexdigest()
        if not secret or not hmac.compare_digest(expected, parts.get("v1", "")):
            raise MobileMoneyError("Signature Wave invalide.")
        if abs(time.time() - int(parts.get("t", "0"))) > 600:
            raise MobileMoneyError("Webhook Wave trop ancien.")
        event = json.loads(body)
        data = event.get("data", {})
        status = {
            "checkout.session.completed": PaymentIntent.Status.SUCCEEDED,
            "checkout.session.payment_failed": PaymentIntent.Status.FAILED,
        }.get(event.get("type"))
        return {"intent_id": data.get("client_reference"), "reference": data.get("id"), "status": status,
                "transaction": data.get("transaction_id", "")}


class OrangeMoneyProvider:
    """Orange Money Web Payment (OAuth2 + webpayment + notification)."""

    name = "orange"
    api = "https://api.orange.com"

    def _token(self) -> str:
        cid, secret = os.getenv("ORANGE_MONEY_CLIENT_ID", ""), os.getenv("ORANGE_MONEY_CLIENT_SECRET", "")
        if not cid or not secret:
            raise MobileMoneyError("ORANGE_MONEY_CLIENT_ID / ORANGE_MONEY_CLIENT_SECRET manquants.")
        import base64

        basic = base64.b64encode(f"{cid}:{secret}".encode()).decode()
        req = urllib.request.Request(
            f"{self.api}/oauth/v3/token", data=b"grant_type=client_credentials", method="POST",
            headers={"Authorization": f"Basic {basic}", "Content-Type": "application/x-www-form-urlencoded"},
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
                return json.loads(resp.read())["access_token"]
        except OSError as exc:
            raise MobileMoneyError(f"Orange Money injoignable : {exc}") from exc

    def create_checkout(self, intent: PaymentIntent) -> Checkout:
        country = os.getenv("ORANGE_MONEY_COUNTRY", "ml")
        back = f"{_frontend()}/paiement-en-ligne/{intent.id}"
        res = _http_json(
            f"{self.api}/orange-money-webpay/{country}/v1/webpayment",
            {
                "merchant_key": os.getenv("ORANGE_MONEY_MERCHANT_KEY", ""),
                "currency": os.getenv("ORANGE_MONEY_CURRENCY", "XOF"),
                "order_id": str(intent.id),
                "amount": int(intent.amount_xof),
                "return_url": f"{back}?etat=ok",
                "cancel_url": f"{back}?etat=erreur",
                "notif_url": f"{_api_base()}/api/payments/online/webhook/orange/",
                "lang": "fr",
                "reference": intent.invoice.number,
            },
            {"Authorization": f"Bearer {self._token()}"},
        )
        intent.failure_reason = ""  # notif_token conservé pour vérifier la notification
        return Checkout(res.get("notif_token", "") or res.get("pay_token", ""), res["payment_url"])

    def verify_webhook(self, request) -> dict:
        data = json.loads(request.body or b"{}")
        intent = PaymentIntent.objects.filter(provider_reference=data.get("notif_token", "")).first()
        if intent is None:
            raise MobileMoneyError("Notification Orange inconnue.")
        status = {"SUCCESS": PaymentIntent.Status.SUCCEEDED, "FAILED": PaymentIntent.Status.FAILED}.get(
            str(data.get("status", "")).upper()
        )
        return {"intent_id": str(intent.id), "reference": intent.provider_reference, "status": status,
                "transaction": data.get("txnid", "")}


class MoovProvider:
    """Passerelle Moov Money générique (POST JSON, webhook signé HMAC-SHA256)."""

    name = "moov"

    def create_checkout(self, intent: PaymentIntent) -> Checkout:
        url, key = os.getenv("MOOV_MONEY_API_URL", ""), os.getenv("MOOV_MONEY_API_KEY", "")
        if not url or not key:
            raise MobileMoneyError("MOOV_MONEY_API_URL / MOOV_MONEY_API_KEY manquants.")
        res = _http_json(
            url,
            {
                "amount": int(intent.amount_xof), "currency": "XOF", "reference": str(intent.id),
                "phone": intent.phone,
                "callback_url": f"{_api_base()}/api/payments/online/webhook/moov/",
            },
            {"Authorization": f"Bearer {key}"},
        )
        return Checkout(str(res.get("id", "")), res.get("payment_url", ""))

    def verify_webhook(self, request) -> dict:
        secret = os.getenv("MOOV_MONEY_WEBHOOK_SECRET", "")
        expected = hmac.new(secret.encode(), request.body, hashlib.sha256).hexdigest()
        if not secret or not hmac.compare_digest(expected, request.headers.get("X-Signature", "")):
            raise MobileMoneyError("Signature Moov invalide.")
        data = json.loads(request.body)
        status = {"SUCCESS": PaymentIntent.Status.SUCCEEDED, "FAILED": PaymentIntent.Status.FAILED}.get(
            str(data.get("status", "")).upper()
        )
        return {"intent_id": data.get("reference"), "reference": str(data.get("id", "")), "status": status,
                "transaction": data.get("transaction_id", "")}


REAL = {
    PaymentIntent.Provider.WAVE: WaveProvider,
    PaymentIntent.Provider.ORANGE_MONEY: OrangeMoneyProvider,
    PaymentIntent.Provider.MOOV_MONEY: MoovProvider,
}
WEBHOOKS = {"wave": WaveProvider, "orange": OrangeMoneyProvider, "moov": MoovProvider}


def sandbox_mode() -> bool:
    return os.getenv("MOBILE_MONEY_BACKEND", "sandbox").strip().lower() != "live"


def provider_for(provider_code: str):
    return SandboxProvider() if sandbox_mode() else REAL[provider_code]()


# --- Cycle de vie ------------------------------------------------------------


def start_payment(*, invoice, provider: str, amount: Decimal | None, phone: str, user, cash_account=None) -> PaymentIntent:
    from apps.farms.regional import assert_payment_method_allowed
    from apps.invoicing.models import Invoice

    if invoice.invoice_type != Invoice.InvoiceType.CUSTOMER:
        raise ValueError("Le paiement en ligne ne concerne que les factures clients.")
    if invoice.status in (Invoice.Status.CANCELLED, Invoice.Status.PAID, Invoice.Status.DRAFT):
        raise ValueError("Cette facture ne peut pas être payée en ligne.")
    remaining = invoice.total_xof - invoice.amount_paid_xof
    amount = Decimal(amount or remaining)
    if amount <= 0 or amount > remaining:
        raise ValueError(f"Montant invalide (reste dû : {int(remaining)} FCFA).")
    assert_payment_method_allowed(invoice.farm, Payment.Method.MOBILE_MONEY)
    backend = provider_for(provider)
    intent = PaymentIntent.objects.create(
        farm=invoice.farm, invoice=invoice, provider=provider, backend=backend.name,
        amount_xof=amount, phone=phone, cash_account=cash_account,
        expires_at=timezone.now() + INTENT_TTL, created_by=user,
    )
    try:
        checkout = backend.create_checkout(intent)
    except (MobileMoneyError, KeyError, ValueError) as exc:
        intent.status = PaymentIntent.Status.FAILED
        intent.failure_reason = str(exc)[:250]
        intent.save(update_fields=["status", "failure_reason", "updated_at"])
        raise ValueError(f"Paiement impossible : {exc}") from exc
    intent.provider_reference = checkout.reference
    intent.checkout_url = checkout.url
    intent.save(update_fields=["provider_reference", "checkout_url", "updated_at"])
    return intent


@transaction.atomic
def complete_intent(intent_id, *, status: str, transaction_ref: str = "", reason: str = "") -> PaymentIntent:
    """Idempotent : un webhook rejoué ne crée jamais deux paiements."""
    from .services import pay_invoice

    intent = PaymentIntent.objects.select_for_update().select_related("invoice", "farm").get(pk=intent_id)
    if intent.status != PaymentIntent.Status.PENDING:
        return intent
    if status == PaymentIntent.Status.SUCCEEDED:
        payment = pay_invoice(
            invoice=intent.invoice,
            amount_xof=intent.amount_xof,
            method=Payment.Method.MOBILE_MONEY,
            cash_account=intent.cash_account,
            user=intent.created_by,
            notes=f"Paiement en ligne {intent.get_provider_display()} — facture {intent.invoice.number}",
            mm_operator=intent.get_provider_display(),
            mm_transaction_ref=(transaction_ref or intent.provider_reference)[:120],
        )
        intent.payment = payment
    intent.status = status
    intent.failure_reason = reason[:250]
    intent.completed_at = timezone.now()
    intent.save()
    if status == PaymentIntent.Status.SUCCEEDED:
        _send_receipt(intent)
    return intent


def _send_receipt(intent: PaymentIntent) -> None:
    from apps.notifications.backends import is_live
    from apps.notifications.messages import invoice_message
    from apps.notifications.services import send_message

    invoice = intent.invoice
    phone = intent.phone or (invoice.partner.phone if invoice.partner_id else "")
    if phone and is_live():
        invoice.refresh_from_db()
        send_message(to=phone, message=invoice_message(invoice, receipt=True), kind="receipt",
                     farm=intent.farm, reference=str(invoice.id))


def expire_stale() -> int:
    return PaymentIntent.objects.filter(
        status=PaymentIntent.Status.PENDING, expires_at__lt=timezone.now()
    ).update(status=PaymentIntent.Status.EXPIRED, completed_at=timezone.now())


def intent_from_sandbox_token(token: str):
    try:
        data = signing.loads(token, salt=SANDBOX_SALT, max_age=int(INTENT_TTL.total_seconds()))
    except signing.BadSignature:
        return None
    return PaymentIntent.objects.select_related("invoice", "farm").filter(pk=data["i"]).first()
