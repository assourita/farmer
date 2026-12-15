from rest_framework import serializers

from .models import Breed, Species


class SpeciesSerializer(serializers.ModelSerializer):
    class Meta:
        model = Species
        fields = ("id", "code", "name", "description", "is_active")
        read_only_fields = fields


class BreedSerializer(serializers.ModelSerializer):
    species_code = serializers.CharField(source="species.code", read_only=True)
    species_name = serializers.CharField(source="species.name", read_only=True)

    class Meta:
        model = Breed
        fields = (
            "id",
            "species",
            "species_code",
            "species_name",
            "code",
            "name",
            "characteristics",
            "is_active",
            "farm",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "farm", "created_at", "updated_at")


class BreedCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Breed
        fields = ("species", "code", "name", "characteristics", "is_active")
