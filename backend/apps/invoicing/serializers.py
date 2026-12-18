from decimal import Decimal

from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.common.documents import next_document_number

from .models import Invoice, InvoiceItem


class InvoiceItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceItem
        fields = (
            "id",
            "product",
            "description",
            "quantity",
            "unit",
            "unit_price_xof",
            "line_total_xof",
        )
        read_only_fields = ("id", "line_total_xof")


class InvoiceSerializer(serializers.ModelSerializer):
    items = InvoiceItemSerializer(many=True)
    balance_due_xof = serializers.DecimalField(
        max_digits=14, decimal_places=0, read_only=True
    )
    partner_name = serializers.CharField(source="partner.name", read_only=True)
    partner_phone = serializers.CharField(source="partner.phone", read_only=True)
    days_overdue = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = (
            "id",
            "number",
            "invoice_type",
            "status",
            "partner",
            "partner_name",
            "partner_phone",
            "days_overdue",
            "purchase_order",
            "sales_order",
            "delivery_note",
            "issued_at",
            "due_at",
            "subtotal_xof",
            "tax_xof",
            "total_xof",
            "amount_paid_xof",
            "balance_due_xof",
            "payment_authorized_at",
            "notes",
            "items",
            "created_at",
        )
        read_only_fields = (
            "id",
            "status",
            "subtotal_xof",
            "total_xof",
            "amount_paid_xof",
            "balance_due_xof",
            "payment_authorized_at",
            "created_at",
        )
        extra_kwargs = {"number": {"required": False, "allow_blank": True}}

    def get_days_overdue(self, obj) -> int:
        """Jours de retard après l'échéance, 0 si payée, annulée ou pas échue."""
        from django.utils import timezone

        if not obj.due_at or obj.status not in (
            Invoice.Status.ISSUED,
            Invoice.Status.PARTIALLY_PAID,
        ):
            return 0
        return max((timezone.localdate() - obj.due_at).days, 0)

    def create(self, validated_data):
        from apps.farms.regional import get_farm_settings

        items_data = validated_data.pop("items")
        farm = validated_data.pop("farm", None) or self.context["farm"]
        user = self.context["request"].user
        assert_same_farm(
            validated_data.get("partner"),
            validated_data.get("purchase_order"),
            validated_data.get("sales_order"),
            validated_data.get("delivery_note"),
            farm=farm,
        )
        prefix = (
            "FC"
            if validated_data["invoice_type"] == Invoice.InvoiceType.CUSTOMER
            else "FF"
        )
        tax = Decimal(validated_data.pop("tax_xof", 0) or 0)
        manual_number = (validated_data.pop("number", None) or "").strip()
        settings = get_farm_settings(farm)
        if settings.invoice_numbering_auto:
            number = next_document_number(Invoice, farm, prefix)
        else:
            if not manual_number:
                raise serializers.ValidationError(
                    {
                        "number": "Numérotation manuelle : indiquer le numéro de facture."
                    }
                )
            if Invoice.objects.filter(farm=farm, number=manual_number).exists():
                raise serializers.ValidationError(
                    {"number": "Ce numéro de facture existe déjà."}
                )
            number = manual_number
        invoice = Invoice.objects.create(
            farm=farm,
            number=number,
            created_by=user,
            status=Invoice.Status.ISSUED,
            tax_xof=tax,
            **validated_data,
        )
        subtotal = Decimal("0")
        for item in items_data:
            assert_same_farm(item.get("product"), farm=farm)
            qty = Decimal(item["quantity"])
            price = Decimal(item["unit_price_xof"])
            line_total = (qty * price).quantize(Decimal("1"))
            InvoiceItem.objects.create(
                farm=farm,
                invoice=invoice,
                product=item.get("product"),
                description=item["description"],
                quantity=qty,
                unit=item.get("unit", "unité"),
                unit_price_xof=price,
                line_total_xof=line_total,
            )
            subtotal += line_total
        invoice.subtotal_xof = subtotal
        invoice.tax_xof = tax
        invoice.total_xof = subtotal + tax
        invoice.save(
            update_fields=["subtotal_xof", "tax_xof", "total_xof", "updated_at"]
        )
        return invoice
