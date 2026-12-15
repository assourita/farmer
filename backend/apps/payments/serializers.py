from rest_framework import serializers

from .models import Payment, PaymentAllocation


class PaymentAllocationSerializer(serializers.Serializer):
    invoice_id = serializers.UUIDField()
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0)


class PaymentCreateSerializer(serializers.Serializer):
    direction = serializers.ChoiceField(choices=Payment.Direction.choices)
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0)
    paid_at = serializers.DateTimeField()
    partner_id = serializers.UUIDField(required=False)
    cash_account_id = serializers.UUIDField(required=False)
    reference = serializers.CharField(required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    allocations = PaymentAllocationSerializer(many=True, required=False)
    mm_operator = serializers.CharField(required=False, allow_blank=True, default="")
    mm_transaction_ref = serializers.CharField(required=False, allow_blank=True, default="")
    bank_name = serializers.CharField(required=False, allow_blank=True, default="")
    bank_reference = serializers.CharField(required=False, allow_blank=True, default="")
    check_number = serializers.CharField(required=False, allow_blank=True, default="")
    check_bank = serializers.CharField(required=False, allow_blank=True, default="")


class PaymentSerializer(serializers.ModelSerializer):
    allocations = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = (
            "id",
            "reference",
            "direction",
            "method",
            "status",
            "amount_xof",
            "currency",
            "partner",
            "cash_account",
            "paid_at",
            "mm_operator",
            "mm_transaction_ref",
            "bank_name",
            "bank_reference",
            "check_number",
            "check_bank",
            "notes",
            "allocations",
            "created_at",
        )
        read_only_fields = fields

    def get_allocations(self, obj):
        return [
            {
                "invoice_id": str(a.invoice_id),
                "amount_xof": a.amount_xof,
                "invoice_number": a.invoice.number,
            }
            for a in obj.allocations.select_related("invoice").all()
        ]
