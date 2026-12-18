from decimal import Decimal

from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.common.documents import next_document_number

from .models import SalesOrder, SalesOrderItem, SalesQuote, SalesQuoteItem


class SalesQuoteItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesQuoteItem
        fields = (
            "id",
            "product",
            "animal",
            "batch",
            "description",
            "quantity",
            "unit",
            "unit_price_xof",
            "line_total_xof",
        )
        read_only_fields = ("id", "line_total_xof")


class SalesQuoteSerializer(serializers.ModelSerializer):
    items = SalesQuoteItemSerializer(many=True)
    customer_name = serializers.CharField(source="customer.name", read_only=True)

    class Meta:
        model = SalesQuote
        fields = (
            "id",
            "number",
            "customer",
            "customer_name",
            "status",
            "quoted_at",
            "valid_until",
            "notes",
            "total_xof",
            "items",
            "created_at",
        )
        read_only_fields = ("id", "total_xof", "created_at")
        extra_kwargs = {"number": {"required": False, "allow_blank": True}}

    def create(self, validated_data):
        from apps.farms.regional import get_farm_settings

        items_data = validated_data.pop("items")
        farm = validated_data.pop("farm", None) or self.context["farm"]
        user = self.context["request"].user
        assert_same_farm(validated_data.get("customer"), farm=farm)
        manual_number = (validated_data.pop("number", None) or "").strip()
        settings = get_farm_settings(farm)
        if settings.quote_numbering_auto:
            number = next_document_number(SalesQuote, farm, "DV")
        else:
            if not manual_number:
                raise serializers.ValidationError(
                    {"number": "Numérotation manuelle : indiquer le numéro de devis."}
                )
            if SalesQuote.objects.filter(farm=farm, number=manual_number).exists():
                raise serializers.ValidationError(
                    {"number": "Ce numéro de devis existe déjà."}
                )
            number = manual_number
        quote = SalesQuote.objects.create(
            farm=farm,
            number=number,
            created_by=user,
            **validated_data,
        )
        total = Decimal("0")
        for item in items_data:
            assert_same_farm(
                item.get("product"), item.get("animal"), item.get("batch"), farm=farm
            )
            qty = Decimal(item["quantity"])
            price = Decimal(item["unit_price_xof"])
            line_total = (qty * price).quantize(Decimal("1"))
            SalesQuoteItem.objects.create(
                farm=farm,
                quote=quote,
                product=item.get("product"),
                animal=item.get("animal"),
                batch=item.get("batch"),
                description=item["description"],
                quantity=qty,
                unit=item.get("unit", "unité"),
                unit_price_xof=price,
                line_total_xof=line_total,
            )
            total += line_total
        quote.total_xof = total
        quote.save(update_fields=["total_xof", "updated_at"])
        return quote


class SalesOrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesOrderItem
        fields = (
            "id",
            "product",
            "animal",
            "batch",
            "description",
            "quantity_ordered",
            "quantity_delivered",
            "unit",
            "unit_price_xof",
            "line_total_xof",
        )
        read_only_fields = fields


class SalesOrderSerializer(serializers.ModelSerializer):
    items = SalesOrderItemSerializer(many=True, required=False)
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    is_invoiced = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = SalesOrder
        fields = (
            "id",
            "number",
            "quote",
            "customer",
            "customer_name",
            "is_invoiced",
            "status",
            "ordered_at",
            "notes",
            "total_xof",
            "items",
            "created_at",
        )
        read_only_fields = ("id", "number", "status", "total_xof", "created_at")

    def create(self, validated_data):
        items_data = validated_data.pop("items", [])
        farm = validated_data.pop("farm", None) or self.context["farm"]
        user = self.context["request"].user
        quote = validated_data.get("quote")
        assert_same_farm(validated_data.get("customer"), quote, farm=farm)
        order = SalesOrder.objects.create(
            farm=farm,
            number=next_document_number(SalesOrder, farm, "CV"),
            created_by=user,
            status=SalesOrder.Status.CONFIRMED,
            **validated_data,
        )
        total = Decimal("0")
        if quote and not items_data:
            for qitem in quote.items.all():
                SalesOrderItem.objects.create(
                    farm=farm,
                    order=order,
                    product=qitem.product,
                    animal=qitem.animal,
                    batch=qitem.batch,
                    description=qitem.description,
                    quantity_ordered=qitem.quantity,
                    unit=qitem.unit,
                    unit_price_xof=qitem.unit_price_xof,
                    line_total_xof=qitem.line_total_xof,
                )
                total += qitem.line_total_xof
            quote.status = quote.Status.CONVERTED
            quote.save(update_fields=["status", "updated_at"])
        else:
            for item in items_data:
                assert_same_farm(
                    item.get("product"),
                    item.get("animal"),
                    item.get("batch"),
                    farm=farm,
                )
                qty = Decimal(item["quantity_ordered"])
                price = Decimal(item["unit_price_xof"])
                line_total = (qty * price).quantize(Decimal("1"))
                SalesOrderItem.objects.create(
                    farm=farm,
                    order=order,
                    product=item.get("product"),
                    animal=item.get("animal"),
                    batch=item.get("batch"),
                    description=item["description"],
                    quantity_ordered=qty,
                    unit=item.get("unit", "unité"),
                    unit_price_xof=price,
                    line_total_xof=line_total,
                )
                total += line_total
        order.total_xof = total
        order.save(update_fields=["total_xof", "updated_at"])
        return order
