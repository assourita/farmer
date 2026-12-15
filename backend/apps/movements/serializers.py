from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import AnimalMovement


class AnimalMovementSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnimalMovement
        fields = (
            "id",
            "movement_type",
            "animal",
            "batch",
            "quantity",
            "origin",
            "destination",
            "moved_at",
            "reason",
            "comment",
            "created_at",
        )
        read_only_fields = ("id", "created_at")

    def validate(self, attrs):
        farm = self.context["farm"]
        animal = attrs.get("animal")
        batch = attrs.get("batch")
        if not animal and not batch:
            raise serializers.ValidationError(
                "Indiquez un animal ou un lot concerné."
            )
        assert_same_farm(animal, batch, farm=farm)
        return attrs
