from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import user_can_approve_financial

from .models import CashAccount, FinancialTransaction
from .serializers import (
    CashAccountSerializer,
    FinancialTransactionSerializer,
    ManualMovementSerializer,
    TransferSerializer,
)
from .services import apply_account_movement, transfer_between_accounts


class CashAccountListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("finance.view", "treasury.manage", "payments.record"),
        "POST": ("treasury.manage",),
    }
    serializer_class = CashAccountSerializer
    queryset = CashAccount.objects.all()
    filterset_fields = ("account_type", "is_active")

    def perform_create(self, serializer):
        serializer.save(farm=self.get_farm(), balance_xof=0)


class CashAccountDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("finance.view", "treasury.manage", "payments.record"),
        "PUT": ("treasury.manage",),
        "PATCH": ("treasury.manage",),
    }
    serializer_class = CashAccountSerializer
    queryset = CashAccount.objects.all()
    lookup_field = "id"


class TransactionListView(FarmQuerysetMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view", "treasury.manage")
    serializer_class = FinancialTransactionSerializer
    queryset = FinancialTransaction.objects.select_related("account")
    filterset_fields = ("account", "tx_type")
    search_fields = ("reference", "notes", "category")


class TransferView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("treasury.manage",)

    def post(self, request):
        farm = get_request_farm(request)
        serializer = TransferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            from_acc = CashAccount.objects.get(id=data["from_account_id"], farm=farm)
            to_acc = CashAccount.objects.get(id=data["to_account_id"], farm=farm)
            out_tx, in_tx = transfer_between_accounts(
                farm=farm,
                from_account=from_acc,
                to_account=to_acc,
                amount_xof=data["amount_xof"],
                user=request.user,
                notes=data.get("notes", ""),
            )
        except CashAccount.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {
                "out": FinancialTransactionSerializer(out_tx).data,
                "in": FinancialTransactionSerializer(in_tx).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ManualMovementView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("treasury.manage",)

    def post(self, request):
        farm = get_request_farm(request)
        serializer = ManualMovementSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        # Décaissement hors facture : gérant uniquement.
        is_outflow = data["tx_type"] == FinancialTransaction.TxType.OUT
        if is_outflow and not user_can_approve_financial(user=request.user, farm=farm):
            raise PermissionDenied(
                "Seul le gérant peut enregistrer une sortie hors facture."
            )
        try:
            account = CashAccount.objects.get(id=data["account_id"], farm=farm)
            tx = apply_account_movement(
                farm=farm,
                account=account,
                tx_type=data["tx_type"],
                amount_xof=data["amount_xof"],
                category=data.get("category", ""),
                reference=data.get("reference", ""),
                notes=data.get("notes", ""),
                user=request.user,
            )
        except CashAccount.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            FinancialTransactionSerializer(tx).data, status=status.HTTP_201_CREATED
        )
