from rest_framework import serializers

from .models import SpendingRequest


class SpendingRequestSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    account_name = serializers.CharField(source="cash_account.name", read_only=True)
    account_balance_xof = serializers.DecimalField(
        source="cash_account.balance_xof", max_digits=14, decimal_places=0, read_only=True
    )
    employee_name = serializers.SerializerMethodField()
    requested_by_name = serializers.SerializerMethodField()
    decided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = SpendingRequest
        fields = (
            "id",
            "kind",
            "kind_label",
            "status",
            "status_label",
            "label",
            "category",
            "amount_xof",
            "cash_account",
            "account_name",
            "account_balance_xof",
            "employee",
            "employee_name",
            "period_start",
            "period_end",
            "notes",
            "requested_by_name",
            "decided_by_name",
            "decided_at",
            "decision_note",
            "created_at",
        )
        read_only_fields = fields

    def get_employee_name(self, obj):
        return str(obj.employee) if obj.employee_id else ""

    @staticmethod
    def _name(user):
        return (user.get_full_name() or user.username) if user else ""

    def get_requested_by_name(self, obj):
        return self._name(obj.requested_by)

    def get_decided_by_name(self, obj):
        return self._name(obj.decided_by)


def pending_response(row: SpendingRequest) -> dict:
    """Réponse commune des écrans de caisse et de paie quand l'accord manque."""
    return {
        "pending_approval": True,
        "detail": "Dépense envoyée au propriétaire. Elle sera payée après son accord.",
        "spending_request": SpendingRequestSerializer(row).data,
    }
