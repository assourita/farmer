from rest_framework import serializers

from apps.batches.models import AnimalBatch
from apps.facilities.models import Building
from apps.inventory.models import InventoryItem

from .models import EggCollection, FeedConsumption


class EggCollectionSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    batch_headcount = serializers.IntegerField(
        source="batch.current_count", read_only=True
    )
    net_quantity = serializers.IntegerField(read_only=True)
    lay_rate_percent = serializers.SerializerMethodField()
    building_name = serializers.CharField(
        source="building.name", read_only=True, default=None
    )
    created_by_username = serializers.CharField(
        source="created_by.username", read_only=True, default=None
    )
    # Input helpers (not model fields alone)
    trays_count = serializers.IntegerField(required=False, allow_null=True)
    grades = serializers.DictField(required=False)

    class Meta:
        model = EggCollection
        fields = (
            "id",
            "collected_at",
            "batch",
            "batch_code",
            "batch_name",
            "batch_headcount",
            "building",
            "building_name",
            "unit_mode",
            "trays_count",
            "quantity",
            "broken",
            "grades",
            "net_quantity",
            "lay_rate_percent",
            "notes",
            "stock_movement",
            "created_by",
            "created_by_username",
            "created_at",
        )
        read_only_fields = (
            "id",
            "stock_movement",
            "created_by",
            "created_at",
            "net_quantity",
            "lay_rate_percent",
        )
        extra_kwargs = {
            "quantity": {"required": False},
        }

    def get_lay_rate_percent(self, obj):
        heads = int(obj.batch.current_count or 0)
        if heads <= 0:
            return None
        return round((obj.net_quantity / heads) * 100, 2)

    def validate_batch(self, batch: AnimalBatch):
        farm = self.context.get("farm")
        if farm and batch.farm_id != farm.id:
            raise serializers.ValidationError("Lot hors ferme active.")
        if batch.species.code != "POULTRY":
            raise serializers.ValidationError("Le lot doit être de type Volailles.")
        return batch

    def validate_building(self, building: Building | None):
        if building is None:
            return building
        farm = self.context.get("farm")
        if farm and building.farm_id != farm.id:
            raise serializers.ValidationError("Bâtiment hors ferme active.")
        return building


class FeedConsumptionSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    item_code = serializers.CharField(source="item.code", read_only=True)
    item_name = serializers.CharField(source="item.name", read_only=True)
    item_unit = serializers.CharField(source="item.unit", read_only=True)
    created_by_username = serializers.CharField(
        source="created_by.username", read_only=True, default=None
    )

    class Meta:
        model = FeedConsumption
        fields = (
            "id",
            "consumed_at",
            "batch",
            "batch_code",
            "batch_name",
            "item",
            "item_code",
            "item_name",
            "item_unit",
            "quantity",
            "unit_cost_xof",
            "total_cost_xof",
            "notes",
            "stock_movement",
            "created_by",
            "created_by_username",
            "created_at",
        )
        read_only_fields = (
            "id",
            "stock_movement",
            "created_by",
            "created_at",
        )

    def validate_batch(self, batch: AnimalBatch):
        farm = self.context.get("farm")
        if farm and batch.farm_id != farm.id:
            raise serializers.ValidationError("Lot hors ferme active.")
        return batch

    def validate_item(self, item: InventoryItem):
        farm = self.context.get("farm")
        if farm and item.farm_id != farm.id:
            raise serializers.ValidationError("Article hors ferme active.")
        if item.category != InventoryItem.Category.FEED:
            raise serializers.ValidationError("Article non alimentaire (FEED).")
        return item
