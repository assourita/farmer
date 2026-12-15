from rest_framework import serializers

from .models import CashAccount, FinancialTransaction


class CashAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = CashAccount
        fields = (
            "id",
            "code",
            "name",
            "account_type",
            "currency",
            "balance_xof",
            "is_active",
            "notes",
            "created_at",
        )
        read_only_fields = ("id", "balance_xof", "created_at")


class FinancialTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinancialTransaction
        fields = (
            "id",
            "account",
            "counterparty_account",
            "tx_type",
            "amount_xof",
            "balance_after_xof",
            "category",
            "payment",
            "reference",
            "notes",
            "occurred_at",
            "created_at",
        )
        read_only_fields = fields


class TransferSerializer(serializers.Serializer):
    from_account_id = serializers.UUIDField()
    to_account_id = serializers.UUIDField()
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class ManualMovementSerializer(serializers.Serializer):
    account_id = serializers.UUIDField()
    tx_type = serializers.ChoiceField(choices=["IN", "OUT"])
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0)
    category = serializers.CharField(required=False, allow_blank=True, default="")
    reference = serializers.CharField(required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
