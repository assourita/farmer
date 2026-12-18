from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.common.documents import next_document_number

from .models import DeliveryNote, DeliveryNoteItem


class DeliveryNoteItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryNoteItem
        fields = ("id", "order_item", "quantity_delivered", "notes")
        read_only_fields = ("id",)


class DeliveryNoteSerializer(serializers.ModelSerializer):
    items = DeliveryNoteItemSerializer(many=True)
    order_number = serializers.CharField(source="sales_order.number", read_only=True)
    customer_name = serializers.CharField(
        source="sales_order.customer.name", read_only=True
    )

    class Meta:
        model = DeliveryNote
        fields = (
            "id",
            "number",
            "sales_order",
            "order_number",
            "customer_name",
            "status",
            "delivered_at",
            "delivered_by",
            "notes",
            "items",
            "created_at",
        )
        read_only_fields = ("id", "number", "status", "delivered_by", "created_at")

    def create(self, validated_data):
        items_data = validated_data.pop("items")
        farm = validated_data.pop("farm", None) or self.context["farm"]
        order = validated_data["sales_order"]
        assert_same_farm(order, farm=farm)
        delivery = DeliveryNote.objects.create(
            farm=farm,
            number=next_document_number(DeliveryNote, farm, "BL"),
            **validated_data,
        )
        for item in items_data:
            order_item = item["order_item"]
            assert_same_farm(order_item, farm=farm)
            if order_item.order_id != order.id:
                raise serializers.ValidationError("Ligne hors commande.")
            DeliveryNoteItem.objects.create(
                farm=farm,
                delivery=delivery,
                order_item=order_item,
                quantity_delivered=item["quantity_delivered"],
                notes=item.get("notes", ""),
            )
        return delivery
