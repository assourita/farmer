from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import MarketListing, MarketOffer


class PublicListingSerializer(serializers.ModelSerializer):
    """Ce que voit un acheteur : ni téléphone, ni nom des employés, ni coûts."""

    farm_name = serializers.CharField(source="farm.name", read_only=True)
    species_name = serializers.CharField(source="species.name", default="", read_only=True)

    class Meta:
        model = MarketListing
        fields = (
            "id", "title", "description", "farm_name", "species_name", "quantity", "unit",
            "unit_price_xof", "average_weight_kg", "region", "available_from", "created_at",
        )


class OfferSerializer(serializers.ModelSerializer):
    total_xof = serializers.DecimalField(max_digits=14, decimal_places=0, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = MarketOffer
        fields = (
            "id", "listing", "buyer_name", "buyer_phone", "quantity", "unit_price_xof",
            "total_xof", "message", "status", "status_label", "answered_at", "created_at",
        )
        read_only_fields = ("listing", "answered_at")


class PublicOfferSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarketOffer
        fields = ("buyer_name", "buyer_phone", "quantity", "unit_price_xof", "message")

    def validate_buyer_phone(self, value):
        digits = "".join(c for c in value if c.isdigit())
        if len(digits) < 8:
            raise serializers.ValidationError("Numéro de téléphone invalide.")
        return value

    def validate(self, attrs):
        listing = self.context["listing"]
        if attrs["quantity"] < 1 or attrs["quantity"] > listing.quantity:
            raise serializers.ValidationError({"quantity": f"Entre 1 et {listing.quantity}."})
        if attrs["unit_price_xof"] <= 0:
            raise serializers.ValidationError({"unit_price_xof": "Prix requis."})
        return attrs


class ListingSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    batch_code = serializers.CharField(source="batch.code", default="", read_only=True)
    new_offers = serializers.SerializerMethodField()
    best_offer_xof = serializers.SerializerMethodField()

    class Meta:
        model = MarketListing
        fields = (
            "id", "batch", "batch_code", "species", "title", "description", "quantity", "unit",
            "unit_price_xof", "average_weight_kg", "region", "available_from", "status",
            "status_label", "new_offers", "best_offer_xof", "created_at",
        )

    def get_new_offers(self, obj):
        return sum(1 for o in obj.offers.all() if o.status == MarketOffer.Status.NEW)

    def get_best_offer_xof(self, obj):
        prices = [o.unit_price_xof for o in obj.offers.all() if o.status != MarketOffer.Status.REJECTED]
        return int(max(prices)) if prices else None

    def validate(self, attrs):
        farm = self.context["farm"]
        batch = attrs.get("batch")
        assert_same_farm(batch, farm=farm)
        if batch is not None:
            attrs.setdefault("species", batch.species)
            qty = attrs.get("quantity")
            if qty and batch.current_count and qty > batch.current_count:
                raise serializers.ValidationError(
                    {"quantity": f"Le lot ne compte que {batch.current_count} sujets."}
                )
        if attrs.get("unit_price_xof") is not None and attrs["unit_price_xof"] <= 0:
            raise serializers.ValidationError({"unit_price_xof": "Prix requis."})
        return attrs
