from decimal import Decimal

from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.common.documents import next_document_number

from .models import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseRequest,
    PurchaseRequestItem,
)


class PurchaseRequestItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = PurchaseRequestItem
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


class PurchaseRequestSerializer(serializers.ModelSerializer):
    items = PurchaseRequestItemSerializer(many=True, required=False)
    supplier_name = serializers.CharField(
        source="supplier.name", read_only=True, default=None
    )
    requested_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseRequest
        fields = (
            "id",
            "number",
            "category",
            "status",
            "supplier",
            "supplier_name",
            "requested_by",
            "requested_by_name",
            "approved_by",
            "approved_at",
            "rejection_reason",
            "notes",
            "total_estimated_xof",
            "items",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "number",
            "status",
            "requested_by",
            "approved_by",
            "approved_at",
            "rejection_reason",
            "total_estimated_xof",
            "created_at",
            "updated_at",
        )

    def get_requested_by_name(self, obj):
        user = obj.requested_by
        return (user.get_full_name() or user.username) if user else None

    def create(self, validated_data):
        items_data = validated_data.pop("items", [])
        farm = validated_data.pop("farm", None) or self.context["farm"]
        user = self.context["request"].user
        assert_same_farm(validated_data.get("supplier"), farm=farm)
        request = PurchaseRequest.objects.create(
            farm=farm,
            number=next_document_number(PurchaseRequest, farm, "DA"),
            requested_by=user,
            **validated_data,
        )
        total = Decimal("0")
        for item in items_data:
            assert_same_farm(item.get("product"), farm=farm)
            qty = Decimal(item["quantity"])
            price = Decimal(item.get("unit_price_xof") or 0)
            line_total = (qty * price).quantize(Decimal("1"))
            PurchaseRequestItem.objects.create(
                farm=farm,
                request=request,
                product=item.get("product"),
                description=item["description"],
                quantity=qty,
                unit=item.get("unit", "unité"),
                unit_price_xof=price,
                line_total_xof=line_total,
            )
            total += line_total
        request.total_estimated_xof = total
        request.save(update_fields=["total_estimated_xof", "updated_at"])
        return request


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = PurchaseOrderItem
        fields = (
            "id",
            "product",
            "description",
            "quantity_ordered",
            "quantity_received",
            "unit",
            "unit_price_xof",
            "line_total_xof",
        )
        read_only_fields = fields


class PurchaseOrderSerializer(serializers.ModelSerializer):
    items = PurchaseOrderItemSerializer(many=True, read_only=True)
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = (
            "id",
            "number",
            "purchase_request",
            "supplier",
            "supplier_name",
            "status",
            "ordered_at",
            "notes",
            "total_xof",
            "items",
            "created_at",
        )
        read_only_fields = fields


class GoodsReceiptItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = GoodsReceiptItem
        fields = (
            "id",
            "order_item",
            "quantity_received",
            "quality_ok",
            "notes",
        )
        read_only_fields = ("id",)


class GoodsReceiptSerializer(serializers.ModelSerializer):
    items = GoodsReceiptItemSerializer(many=True)

    class Meta:
        model = GoodsReceipt
        fields = (
            "id",
            "number",
            "purchase_order",
            "status",
            "received_at",
            "received_by",
            "notes",
            "items",
            "created_at",
        )
        read_only_fields = ("id", "number", "status", "received_by", "created_at")

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        farm = validated_data.pop("farm", None) or self.context["farm"]
        order = validated_data["purchase_order"]
        assert_same_farm(order, farm=farm)
        receipt = GoodsReceipt.objects.create(
            farm=farm,
            number=next_document_number(GoodsReceipt, farm, "BR"),
            **validated_data,
        )
        for item in items_data:
            order_item = item["order_item"]
            assert_same_farm(order_item, farm=farm)
            if order_item.order_id != order.id:
                raise serializers.ValidationError(
                    "La ligne ne appartient pas à cette commande."
                )
            GoodsReceiptItem.objects.create(
                farm=farm,
                receipt=receipt,
                order_item=order_item,
                quantity_received=item["quantity_received"],
                quality_ok=item.get("quality_ok", True),
                notes=item.get("notes", ""),
            )
        return receipt
