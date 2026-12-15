from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import Product, ProductCategory


class ProductCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductCategory
        fields = ("id", "code", "name", "is_active", "created_at")
        read_only_fields = ("id", "created_at")


class ProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = (
            "id",
            "code",
            "name",
            "product_type",
            "category",
            "description",
            "unit",
            "purchase_price_xof",
            "sale_price_xof",
            "track_stock",
            "inventory_item",
            "species",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        assert_same_farm(
            attrs.get("category") or getattr(self.instance, "category", None),
            attrs.get("inventory_item") or getattr(self.instance, "inventory_item", None),
            farm=farm,
        )
        return attrs
