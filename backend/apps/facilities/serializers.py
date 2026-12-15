from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.species.models import Species

from .models import Building, Enclosure, FacilityZone


class FacilityZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = FacilityZone
        fields = (
            "id",
            "code",
            "name",
            "description",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class BuildingSerializer(serializers.ModelSerializer):
    zone_name = serializers.CharField(source="zone.name", read_only=True, default=None)

    class Meta:
        model = Building
        fields = (
            "id",
            "zone",
            "zone_name",
            "code",
            "name",
            "building_type",
            "capacity",
            "condition",
            "responsible",
            "observations",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        zone = attrs.get("zone") or getattr(self.instance, "zone", None)
        assert_same_farm(zone, farm=farm)
        return attrs


class EnclosureSerializer(serializers.ModelSerializer):
    building_name = serializers.CharField(
        source="building.name", read_only=True, default=None
    )
    allowed_species_ids = serializers.PrimaryKeyRelatedField(
        source="allowed_species",
        many=True,
        queryset=Species.objects.all(),
        required=False,
    )

    class Meta:
        model = Enclosure
        fields = (
            "id",
            "building",
            "building_name",
            "code",
            "name",
            "enclosure_type",
            "capacity",
            "current_occupancy",
            "allowed_species_ids",
            "condition",
            "responsible",
            "observations",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        building = attrs.get("building") or getattr(self.instance, "building", None)
        assert_same_farm(building, farm=farm)
        return attrs

    def create(self, validated_data):
        species = validated_data.pop("allowed_species", [])
        enclosure = super().create(validated_data)
        if species:
            enclosure.allowed_species.set(species)
        return enclosure

    def update(self, instance, validated_data):
        species = validated_data.pop("allowed_species", None)
        enclosure = super().update(instance, validated_data)
        if species is not None:
            enclosure.allowed_species.set(species)
        return enclosure
