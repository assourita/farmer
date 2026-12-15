from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import AnimalBatch, BatchEvent


class AnimalBatchSerializer(serializers.ModelSerializer):
    species_name = serializers.CharField(source="species.name", read_only=True)

    class Meta:
        model = AnimalBatch
        fields = (
            "id",
            "code",
            "name",
            "species",
            "species_name",
            "breed",
            "formed_at",
            "initial_count",
            "current_count",
            "origin",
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
        assert_same_farm(breed, farm=farm)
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
