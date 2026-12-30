from decimal import Decimal, InvalidOperation

from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.invoicing.models import Invoice
from apps.partners.models import BusinessPartner
from apps.permissions.rbac import HasFarmPermission
from apps.treasury.models import CashAccount

from .models import Payment
from .serializers import PaymentCreateSerializer, PaymentSerializer
from .services import (
    authorize_invoice_payment,
    partner_balance,
    pay_invoice,
    record_payment,
)


class PaymentListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("payments.view", "payments.record", "finance.view")
    serializer_class = PaymentSerializer
    queryset = Payment.objects.select_related("partner", "cash_account")
    filterset_fields = ("direction", "method", "status", "partner")


class PaymentCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("payments.record", "finance.approve")

    def post(self, request):
        farm = get_request_farm(request)
        serializer = PaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        partner = None
        account = None
        if data.get("partner_id"):
            partner = BusinessPartner.objects.filter(
                id=data["partner_id"], farm=farm
            ).first()
            if partner is None:
                return Response(
                    {"detail": "Partenaire introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if data.get("cash_account_id"):
            account = CashAccount.objects.filter(
                id=data["cash_account_id"], farm=farm
            ).first()
            if account is None:
                return Response(
                    {"detail": "Compte de trésorerie introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        try:
            payment = record_payment(
                farm=farm,
                direction=data["direction"],
                method=data["method"],
                amount_xof=data["amount_xof"],
                paid_at=data.get("paid_at") or timezone.now(),
                partner=partner,
                cash_account=account,
                allocations=data.get("allocations") or [],
                user=request.user,
                reference=data.get("reference", ""),
                notes=data.get("notes", ""),
                mm_operator=data.get("mm_operator", ""),
                mm_transaction_ref=data.get("mm_transaction_ref", ""),
                bank_name=data.get("bank_name", ""),
                bank_reference=data.get("bank_reference", ""),
                check_number=data.get("check_number", ""),
                check_bank=data.get("check_bank", ""),
            )
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            PaymentSerializer(payment).data, status=status.HTTP_201_CREATED
        )


class PartnerBalanceView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.view", "payments.view", "finance.view")

    def get(self, request, partner_id):
        farm = get_request_farm(request)
        try:
            partner = BusinessPartner.objects.get(id=partner_id, farm=farm)
        except BusinessPartner.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response({"partner_id": str(partner.id), **partner_balance(farm=farm, partner=partner)})


class AuthorizeInvoicePaymentView(APIView):
    """Le propriétaire autorise le règlement d'une facture fournisseur."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_permissions = ("finance.approve",)

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            invoice = Invoice.objects.get(id=id, farm=farm)
            invoice = authorize_invoice_payment(invoice=invoice, user=request.user)
        except Invoice.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        from apps.invoicing.serializers import InvoiceSerializer

        return Response(InvoiceSerializer(invoice).data)


class PayInvoiceView(APIView):
    """Pay (partially or fully) one invoice; direction inferred from type."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("payments.record", "finance.approve")

    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            invoice = Invoice.objects.select_related("partner").get(id=id, farm=farm)
        except Invoice.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)

        try:
            amount = Decimal(str(request.data.get("amount_xof", "0")))
        except (InvalidOperation, TypeError):
            return Response(
                {"detail": "amount_xof invalide."}, status=status.HTTP_400_BAD_REQUEST
            )

        method = request.data.get("method") or Payment.Method.CASH
        if method not in Payment.Method.values:
            return Response(
                {"detail": "Méthode de paiement invalide."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        account = None
        account_id = request.data.get("cash_account_id")
        if account_id:
            account = CashAccount.objects.filter(id=account_id, farm=farm).first()
            if account is None:
                return Response(
                    {"detail": "Compte de trésorerie introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        paid_at = request.data.get("paid_at") or timezone.now()
        try:
            payment = pay_invoice(
                invoice=invoice,
                amount_xof=amount,
                method=method,
                cash_account=account,
                user=request.user,
                paid_at=paid_at,
                notes=request.data.get("notes", ""),
                mm_operator=request.data.get("mm_operator", ""),
                mm_transaction_ref=request.data.get("mm_transaction_ref", ""),
                bank_name=request.data.get("bank_name", ""),
                bank_reference=request.data.get("bank_reference", ""),
                check_number=request.data.get("check_number", ""),
                check_bank=request.data.get("check_bank", ""),
            )
        except PermissionError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            PaymentSerializer(payment).data, status=status.HTTP_201_CREATED
        )
