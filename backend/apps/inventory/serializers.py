import math
from decimal import Decimal

from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import InventoryItem, StockMovement


class InventoryItemSerializer(serializers.ModelSerializer):
    is_low_stock = serializers.BooleanField(read_only=True)
    avg_daily_out = serializers.SerializerMethodField()
    days_left = serializers.SerializerMethodField()
    suggested_qty = serializers.SerializerMethodField()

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
            "avg_daily_out",
            "days_left",
            "suggested_qty",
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


    # Consommation : moyenne des sorties sur 30 jours (si la liste l'a calculée).
    def _avg(self, obj):
        out = getattr(obj, "out_30d", None)
        if out is None:
            return None
        return Decimal(out) / 30

    def get_avg_daily_out(self, obj):
        avg = self._avg(obj)
        return None if avg is None else str(avg.quantize(Decimal("0.01")))

    def get_days_left(self, obj):
        avg = self._avg(obj)
        if not avg:
            return None
        return int(Decimal(obj.quantity_on_hand) / avg)

    def get_suggested_qty(self, obj):
        """Assez pour 30 jours de consommation, et au moins deux fois le seuil."""
        avg = self._avg(obj) or Decimal("0")
        target = max(Decimal(obj.alert_threshold) * 2, avg * 30)
        need = target - Decimal(obj.quantity_on_hand)
        return math.ceil(need) if need > 0 else 0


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
