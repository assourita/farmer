from django.http import HttpResponse
from rest_framework import generics, permissions
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.permissions.rbac import HasFarmPermission

from .backends import is_live
from .messages import invoice_from_share_token, invoice_message, whatsapp_link
from .models import OutboundMessage
from .reminders import overdue_invoices, send_receivable_reminders, send_vaccine_alerts
from .serializers import OutboundMessageSerializer, RemindSerializer, SendInvoiceSerializer
from .services import send_message


class MessagingStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"live": is_live()})


class OutboundMessageListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.view", "finance.view", "health.manage")
    serializer_class = OutboundMessageSerializer

    def get_queryset(self):
        farm = get_request_farm(self.request)
        qs = OutboundMessage.objects.filter(farm=farm).exclude(kind="otp")
        kind = self.request.query_params.get("kind")
        return qs.filter(kind=kind) if kind else qs


class SendInvoiceView(APIView):
    """Envoie la facture (ou le reçu) au client par WhatsApp / SMS.

    Sans fournisseur configuré, renvoie un lien wa.me prêt à ouvrir.
    """

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.view", "invoices.manage")

    def post(self, request, id):
        from apps.invoicing.models import Invoice

        farm = get_request_farm(request)
        invoice = (
            Invoice.objects.select_related("partner", "farm")
            .filter(id=id, farm=farm)
            .exclude(status=Invoice.Status.CANCELLED)
            .first()
        )
        if invoice is None:
            return Response({"detail": "Facture introuvable."}, status=404)
        ser = SendInvoiceSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        phone = (data.get("phone") or "").strip() or (invoice.partner.phone if invoice.partner_id else "")
        if not phone:
            return Response({"detail": "Indiquez le numéro du client."}, status=400)
        text = invoice_message(invoice, receipt=data["receipt"])
        link = whatsapp_link(phone, text)
        if not is_live():
            return Response({"sent": False, "whatsapp_url": link, "message": text})
        msg = send_message(
            to=phone, message=text, channel=data["channel"],
            kind="receipt" if data["receipt"] else "invoice",
            farm=farm, reference=str(invoice.id), user=request.user,
        )
        return Response(
            {"sent": msg.status == msg.Status.SENT, "error": msg.error, "whatsapp_url": link, "message": text},
            status=200 if msg.status == msg.Status.SENT else 502,
        )


class ReceivableRemindersView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.manage", "finance.view")

    def get(self, request):
        from .messages import reminder_message
        from .reminders import recently_reminded

        farm = get_request_farm(request)
        rows = []
        for inv in overdue_invoices(farm)[:200]:
            phone = inv.partner.phone if inv.partner_id else ""
            text = reminder_message(inv)
            rows.append(
                {
                    "invoice_id": str(inv.id),
                    "number": inv.number,
                    "partner": inv.partner.name if inv.partner_id else "",
                    "phone": phone,
                    "due_at": inv.due_at,
                    "remaining_xof": int(inv.total_xof - inv.amount_paid_xof),
                    "recently_reminded": recently_reminded(farm, inv),
                    "whatsapp_url": whatsapp_link(phone, text) if phone else "",
                }
            )
        return Response({"live": is_live(), "results": rows})

    def post(self, request):
        farm = get_request_farm(request)
        ser = RemindSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        if not is_live():
            return Response(
                {"detail": "Aucun fournisseur WhatsApp/SMS configuré : utilisez les liens WhatsApp."},
                status=409,
            )
        return Response(
            send_receivable_reminders(
                farm, user=request.user,
                invoice_ids=ser.validated_data.get("invoice_ids"),
                force=ser.validated_data["force"],
            )
        )


class VaccineAlertsView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("health.manage", "health.view")

    def get(self, request):
        from .messages import upcoming_vaccines, vaccine_message
        from .reminders import vaccine_recipients

        farm = get_request_farm(request)
        items = upcoming_vaccines(farm)
        text = vaccine_message(farm, items) if items else ""
        return Response(
            {
                "live": is_live(),
                "items": items,
                "message": text,
                "recipients": [
                    {"phone": p, "whatsapp_url": whatsapp_link(p, text)} for p in vaccine_recipients(farm)
                ] if text else [],
            }
        )

    def post(self, request):
        farm = get_request_farm(request)
        if not is_live():
            return Response(
                {"detail": "Aucun fournisseur WhatsApp/SMS configuré : utilisez les liens WhatsApp."},
                status=409,
            )
        return Response(send_vaccine_alerts(farm, user=request.user))


class SharedInvoicePdfView(APIView):
    """Lien public signé (60 jours) envoyé au client avec sa facture."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request, token):
        from apps.reports.pdf import build_invoice_pdf

        invoice = invoice_from_share_token(token)
        if invoice is None:
            return HttpResponse("Lien expiré ou invalide.", status=404, content_type="text/plain; charset=utf-8")
        response = HttpResponse(build_invoice_pdf(invoice=invoice), content_type="application/pdf")
        response["Content-Disposition"] = f'inline; filename="facture-{invoice.number}.pdf"'
        response["X-Robots-Tag"] = "noindex"
        return response
