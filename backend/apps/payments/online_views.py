"""Paiement Mobile Money en ligne : création, suivi, bac à sable et webhooks."""

from html import escape

from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework import permissions, serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .mobile_money import (
    WEBHOOKS,
    MobileMoneyError,
    complete_intent,
    expire_stale,
    intent_from_sandbox_token,
    sandbox_mode,
    start_payment,
)
from .models import PaymentIntent


class IntentSerializer(serializers.ModelSerializer):
    provider_label = serializers.CharField(source="get_provider_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    invoice_number = serializers.CharField(source="invoice.number", read_only=True)

    class Meta:
        model = PaymentIntent
        fields = (
            "id", "invoice", "invoice_number", "provider", "provider_label", "backend",
            "status", "status_label", "amount_xof", "phone", "provider_reference",
            "checkout_url", "failure_reason", "payment", "expires_at", "completed_at", "created_at",
        )


class StartSerializer(serializers.Serializer):
    invoice_id = serializers.UUIDField()
    provider = serializers.ChoiceField(choices=PaymentIntent.Provider.choices)
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0, required=False)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    cash_account_id = serializers.UUIDField(required=False)


class OnlinePaymentListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("payments.record", "invoices.manage", "sales.manage")

    def get(self, request):
        farm = get_request_farm(request)
        expire_stale()
        qs = PaymentIntent.objects.filter(farm=farm).select_related("invoice")
        invoice = request.query_params.get("invoice")
        if invoice:
            qs = qs.filter(invoice_id=invoice)
        return Response({"sandbox": sandbox_mode(), "results": IntentSerializer(qs[:100], many=True).data})

    def post(self, request):
        from apps.invoicing.models import Invoice
        from apps.treasury.models import CashAccount

        farm = get_request_farm(request)
        ser = StartSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        invoice = Invoice.objects.select_related("partner", "farm").filter(id=data["invoice_id"], farm=farm).first()
        if invoice is None:
            return Response({"detail": "Facture introuvable."}, status=404)
        account = None
        if data.get("cash_account_id"):
            account = CashAccount.objects.filter(farm=farm, id=data["cash_account_id"]).first()
        else:
            account = CashAccount.objects.filter(farm=farm, is_active=True, account_type="MOBILE_MONEY").first()
        phone = (data.get("phone") or "").strip() or (invoice.partner.phone if invoice.partner_id else "")
        try:
            intent = start_payment(
                invoice=invoice, provider=data["provider"], amount=data.get("amount_xof"),
                phone=phone, user=request.user, cash_account=account,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=400)
        from apps.notifications.messages import fmt_xof, whatsapp_link

        text = (
            f"Bonjour, pour régler la facture {invoice.number} ({fmt_xof(intent.amount_xof)}) "
            f"par {intent.get_provider_display()}, ouvrez ce lien : {intent.checkout_url}"
        )
        body = IntentSerializer(intent).data
        body["whatsapp_url"] = whatsapp_link(phone, text) if phone else ""
        body["sandbox"] = sandbox_mode()
        return Response(body, status=201)


class OnlinePaymentDetailView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("payments.record", "invoices.manage", "sales.manage", "invoices.view")

    def get(self, request, id):
        farm = get_request_farm(request)
        expire_stale()
        intent = PaymentIntent.objects.filter(farm=farm, id=id).select_related("invoice").first()
        if intent is None:
            return Response({"detail": "Paiement introuvable."}, status=404)
        return Response(IntentSerializer(intent).data)


SANDBOX_PAGE = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Paiement test</title>
<style>body{{font-family:system-ui,sans-serif;background:#f4f1ea;margin:0;display:grid;place-items:center;min-height:100vh}}
.card{{background:#fff;border-radius:16px;padding:28px;max-width:360px;width:90%;box-shadow:0 8px 30px #0001}}
h1{{font-size:18px;margin:0 0 4px}}.amt{{font-size:30px;font-weight:700;margin:16px 0}}
.tag{{display:inline-block;background:#fff3cd;color:#7a5b00;border-radius:99px;padding:2px 10px;font-size:12px}}
button{{width:100%;padding:14px;border:0;border-radius:10px;font-size:16px;margin-top:10px;cursor:pointer}}
.ok{{background:#1f7a4d;color:#fff}}.ko{{background:#eee}}p{{color:#555;font-size:14px}}</style></head>
<body><div class="card"><span class="tag">Bac à sable — aucun argent réel</span>
<h1>{provider}</h1><p>Facture {number} — {farm}</p><div class="amt">{amount} FCFA</div>{body}</div></body></html>"""


class SandboxCheckoutView(APIView):
    """Page de paiement simulée (mode bac à sable uniquement)."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def _page(self, intent, body):
        return HttpResponse(
            SANDBOX_PAGE.format(
                provider=escape(intent.get_provider_display()), number=escape(intent.invoice.number),
                farm=escape(intent.farm.name), amount=f"{int(intent.amount_xof):,}".replace(",", " "), body=body,
            )
        )

    def get(self, request, token):
        intent = intent_from_sandbox_token(token)
        if intent is None or intent.backend != "sandbox":
            return HttpResponse("Lien expiré.", status=404)
        if intent.status != PaymentIntent.Status.PENDING:
            return self._page(intent, f"<p>Statut : <b>{escape(intent.get_status_display())}</b></p>")
        return self._page(
            intent,
            '<form method="post"><button class="ok" name="r" value="ok">Payer</button>'
            '<button class="ko" name="r" value="ko">Refuser</button></form>',
        )

    def post(self, request, token):
        intent = intent_from_sandbox_token(token)
        if intent is None or intent.backend != "sandbox":
            return HttpResponse("Lien expiré.", status=404)
        ok = request.data.get("r") == "ok"
        intent = complete_intent(
            intent.id,
            status=PaymentIntent.Status.SUCCEEDED if ok else PaymentIntent.Status.FAILED,
            transaction_ref=f"SBX-TX-{intent.id.hex[:8]}",
            reason="" if ok else "Refusé par le client (test)",
        )
        return self._page(intent, f"<p>Statut : <b>{escape(intent.get_status_display())}</b>. Vous pouvez fermer cette page.</p>")


@csrf_exempt
def provider_webhook(request, provider):
    if request.method != "POST" or provider not in WEBHOOKS:
        return HttpResponse(status=404)
    try:
        event = WEBHOOKS[provider]().verify_webhook(request)
    except (MobileMoneyError, ValueError, KeyError):
        return HttpResponse(status=400)
    if not event.get("status") or not event.get("intent_id"):
        return HttpResponse(status=204)
    if not PaymentIntent.objects.filter(pk=event["intent_id"]).exists():
        return HttpResponse(status=404)
    complete_intent(event["intent_id"], status=event["status"], transaction_ref=event.get("transaction", ""))
    return HttpResponse(status=200)
