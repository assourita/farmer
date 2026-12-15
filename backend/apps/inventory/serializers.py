from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import InventoryItem, StockMovement


class InventoryItemSerializer(serializers.ModelSerializer):
    is_low_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = InventoryItem
        fields = (
            "id",
            "code",
            "name",
            "category",
            "unit",
            "quantity_on_hand",
            "alert_threshold",
            "indicative_purchase_price",
            "location",
            "usual_supplier_name",
            "is_active",
            "notes",
            "is_low_stock",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "quantity_on_hand",
            "is_low_stock",
            "created_at",
            "updated_at",
        )


class StockMovementSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.name", read_only=True)
    item_code = serializers.CharField(source="item.code", read_only=True)

    class Meta:
        model = StockMovement
        fields = (
            "id",
            "item",
            "item_code",
            "item_name",
            "movement_type",
            "quantity",
            "quantity_delta",
            "quantity_after",
            "unit_cost_xof",
            "reference",
            "location_from",
            "location_to",
            "reason",
            "notes",
            "moved_at",
            "created_at",
        )
        read_only_fields = (
            "id",
            "quantity_delta",
            "quantity_after",
            "created_at",
        )

    def validate(self, attrs):
        farm = self.context["farm"]
        item = attrs.get("item")
        assert_same_farm(item, farm=farm)
        return attrs


REASON_PRESETS = (
    ("Réception fournisseur", "Réception fournisseur"),
    ("Consommation aliment (lot)", "Consommation aliment (lot)"),
    ("Vente / livraison", "Vente / livraison"),
    ("Perte / casse", "Perte / casse"),
    ("Inventaire physique", "Inventaire physique"),
    ("Ajustement stock", "Ajustement stock"),
    ("Autre", "Autre"),
)


class PhysicalInventorySerializer(serializers.Serializer):
    item = serializers.PrimaryKeyRelatedField(queryset=InventoryItem.objects.all())
    counted_quantity = serializers.DecimalField(max_digits=14, decimal_places=3)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    reference = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_item(self, item):
        farm = self.context.get("farm")
        if farm:
            assert_same_farm(item, farm=farm)
        return item
