from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.species.models import Species

from .models import Building, Enclosure, FacilityZone, PoultryType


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


class PoultryTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = PoultryType
        fields = ("id", "name", "lays_eggs")
        read_only_fields = ("id",)

    def validate_name(self, value):
        value = " ".join(value.split())
        same = PoultryType.objects.filter(
            farm=self.context["farm"], name__iexact=value
        )
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError("Ce type existe déjà.")
        return value


class BuildingSerializer(serializers.ModelSerializer):
    zone_name = serializers.CharField(source="zone.name", read_only=True, default=None)
    poultry_type_name = serializers.CharField(
        source="poultry_type.name", read_only=True, default=None
    )

    class Meta:
        model = Building
        fields = (
            "id",
            "zone",
            "zone_name",
            "code",
            "name",
            "building_type",
            "poultry_type",
            "poultry_type_name",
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
        assert_same_farm(attrs.get("poultry_type"), farm=farm)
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
