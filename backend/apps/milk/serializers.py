from rest_framework import serializers

from .models import MilkCollection


class MilkCollectionSerializer(serializers.ModelSerializer):
    species_code = serializers.CharField(source="species.code", read_only=True)
    species_name = serializers.CharField(source="species.name", read_only=True)
    animal_label = serializers.SerializerMethodField()
    batch_code = serializers.CharField(source="batch.code", read_only=True, default=None)
    net_l = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    created_by_username = serializers.CharField(
        source="created_by.username", read_only=True, default=None
    )

    class Meta:
        model = MilkCollection
        fields = (
            "id",
            "collected_at",
            "session",
            "species",
            "species_code",
            "species_name",
            "animal",
            "animal_label",
            "batch",
            "batch_code",
            "animals_milked",
            "quantity_l",
            "home_use_l",
            "lost_l",
            "net_l",
            "notes",
            "created_by_username",
            "created_at",
        )
        read_only_fields = ("id", "created_at")
        extra_kwargs = {"species": {"required": False}}
        # L'unicité par animal et par traite est vérifiée dans record_milking,
        # avec un message compréhensible.
        validators = []

    def get_animal_label(self, obj):
        if obj.animal_id is None:
            return None
        return f"{obj.animal.internal_id} {obj.animal.name}".strip()


class MilkPriceSerializer(serializers.Serializer):
    price_xof = serializers.DecimalField(
        max_digits=9, decimal_places=0, min_value=1,
        error_messages={"min_value": "Indiquez un prix supérieur à zéro."},
    )
