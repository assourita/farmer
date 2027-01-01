from rest_framework import serializers

from apps.common.api import assert_same_farm
from apps.facilities.models import Building
from apps.species.models import Species

from .models import AnimalBatch, BatchEvent


class AnimalBatchSerializer(serializers.ModelSerializer):
    species_name = serializers.CharField(source="species.name", read_only=True)
    species_code = serializers.CharField(source="species.code", read_only=True)
    building_name = serializers.CharField(
        source="building.name", read_only=True, default=None
    )

    class Meta:
        model = AnimalBatch
        fields = (
            "id",
            "code",
            "name",
            "species",
            "species_name",
            "species_code",
            "breed",
            "formed_at",
            "initial_count",
            "current_count",
            "origin",
            "building",
            "building_name",
            "enclosure_label",
            "responsible",
            "observations",
            "status",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "current_count", "created_at", "updated_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        breed = attrs.get("breed") or getattr(self.instance, "breed", None)
        species = attrs.get("species") or getattr(self.instance, "species", None)
        building = attrs.get("building")
        assert_same_farm(breed, building, farm=farm)
        poultry = species is not None and species.code == Species.Code.POULTRY
        if poultry and building is None and (self.instance is None or "building" in attrs):
            building = Building.match(farm=farm, label=attrs.get("enclosure_label", ""))
            if building is None:
                raise serializers.ValidationError(
                    {"building": "Choisissez le bâtiment où se trouvent ces volailles."}
                )
            attrs["building"] = building
        if poultry and building is not None:
            # Le libellé reste celui du bâtiment : carte, exports et traçabilité le lisent.
            attrs["enclosure_label"] = building.name
        return attrs


class BatchEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = BatchEvent
        fields = (
            "id",
            "batch",
            "event_type",
            "quantity",
            "event_date",
            "reason",
            "notes",
            "created_at",
        )
        read_only_fields = ("id", "created_at")
