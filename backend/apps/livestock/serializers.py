from rest_framework import serializers

from apps.common.api import assert_same_farm

from apps.species.models import Species

from .models import Animal, WeightRecord


class AnimalSerializer(serializers.ModelSerializer):
    species_name = serializers.CharField(source="species.name", read_only=True)
    breed_name = serializers.CharField(source="breed.name", read_only=True, default=None)

    class Meta:
        model = Animal
        fields = (
            "id",
            "internal_id",
            "tag_number",
            "name",
            "species",
            "species_name",
            "breed",
            "breed_name",
            "sex",
            "birth_date",
            "estimated_age_months",
            "origin",
            "acquisition_date",
            "acquisition_price",
            "initial_weight_kg",
            "current_weight_kg",
            "status",
            "sire",
            "dam",
            "batch",
            "enclosure_label",
            "observations",
            "is_archived",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "is_archived", "created_at", "updated_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        breed = attrs.get("breed") or getattr(self.instance, "breed", None)
        sire = attrs.get("sire") or getattr(self.instance, "sire", None)
        dam = attrs.get("dam") or getattr(self.instance, "dam", None)
        batch = attrs.get("batch") or getattr(self.instance, "batch", None)
        assert_same_farm(breed, sire, dam, batch, farm=farm)
        species = attrs.get("species")
        if species is not None and species.code == Species.Code.POULTRY:
            raise serializers.ValidationError(
                {
                    "species": "Les volailles se suivent par lot et par bâtiment, "
                    "dans « Poules et œufs »."
                }
            )
        if breed and attrs.get("species") and breed.species_id != attrs["species"].id:
            raise serializers.ValidationError(
                {"breed": "La race doit correspondre à l'espèce."}
            )
        return attrs


class WeightRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = WeightRecord
        fields = (
            "id",
            "animal",
            "recorded_at",
            "weight_kg",
            "notes",
            "created_at",
        )
        read_only_fields = ("id", "created_at")
