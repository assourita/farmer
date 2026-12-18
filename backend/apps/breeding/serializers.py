from decimal import Decimal

from rest_framework import serializers

from apps.common.api import assert_same_farm

from .models import BatchEconomics, PlannedAction, TabaskiRam, TabaskiReservation


class PlannedActionSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    batch_name = serializers.CharField(source="batch.name", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    done_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PlannedAction
        fields = (
            "id", "batch", "batch_code", "batch_name", "kind", "kind_label", "label",
            "due_date", "status", "status_label", "source", "done_at", "done_by_name", "notes",
        )
        read_only_fields = ("source", "done_at", "done_by_name")

    def get_done_by_name(self, obj):
        u = obj.done_by
        return (u.get_full_name() or u.username) if u else ""

    def validate(self, attrs):
        farm = self.context["farm"]
        if "batch" in attrs:
            assert_same_farm(attrs["batch"], farm=farm)
        return attrs


class BatchEconomicsSerializer(serializers.ModelSerializer):
    class Meta:
        model = BatchEconomics
        fields = ("acquisition_cost_xof", "other_costs_xof", "target_margin_pct")

    def validate_target_margin_pct(self, value):
        if value < 0 or value > Decimal("500"):
            raise serializers.ValidationError("Marge entre 0 et 500 %.")
        return value


class TabaskiReservationSerializer(serializers.ModelSerializer):
    balance_xof = serializers.DecimalField(max_digits=12, decimal_places=0, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    ram_label = serializers.SerializerMethodField()

    class Meta:
        model = TabaskiReservation
        fields = (
            "id", "ram", "ram_label", "customer_name", "customer_phone", "partner",
            "agreed_price_xof", "deposit_xof", "balance_xof", "pickup_date",
            "status", "status_label", "notes", "created_at",
        )

    def get_ram_label(self, obj):
        a = obj.ram.animal
        return " · ".join(filter(None, [a.internal_id, a.name]))

    def validate(self, attrs):
        farm = self.context["farm"]
        ram = attrs.get("ram") or getattr(self.instance, "ram", None)
        assert_same_farm(ram, attrs.get("partner"), farm=farm)
        price = attrs.get("agreed_price_xof", getattr(self.instance, "agreed_price_xof", 0))
        deposit = attrs.get("deposit_xof", getattr(self.instance, "deposit_xof", 0))
        if price is not None and price <= 0:
            raise serializers.ValidationError({"agreed_price_xof": "Prix requis."})
        if deposit and price and deposit > price:
            raise serializers.ValidationError({"deposit_xof": "L'avance dépasse le prix."})
        status = attrs.get("status", getattr(self.instance, "status", TabaskiReservation.Status.RESERVED))
        if ram is not None and status in TabaskiReservation.ACTIVE:
            taken = ram.reservations.filter(status__in=TabaskiReservation.ACTIVE)
            if self.instance is not None:
                taken = taken.exclude(id=self.instance.id)
            if taken.exists():
                raise serializers.ValidationError({"ram": "Ce bélier est déjà réservé."})
        return attrs


class TabaskiRamSerializer(serializers.ModelSerializer):
    internal_id = serializers.CharField(source="animal.internal_id", read_only=True)
    name = serializers.CharField(source="animal.name", read_only=True)
    tag_number = serializers.CharField(source="animal.tag_number", read_only=True)
    current_weight_kg = serializers.DecimalField(
        source="animal.current_weight_kg", max_digits=7, decimal_places=2, read_only=True
    )
    progress_pct = serializers.SerializerMethodField()
    reservation = serializers.SerializerMethodField()

    class Meta:
        model = TabaskiRam
        fields = (
            "id", "animal", "internal_id", "name", "tag_number", "current_weight_kg",
            "target_weight_kg", "target_date", "asking_price_xof", "progress_pct",
            "reservation", "notes",
        )

    def get_progress_pct(self, obj):
        cur, target = obj.animal.current_weight_kg, obj.target_weight_kg
        if not cur or not target:
            return None
        return round(min(float(cur) / float(target) * 100, 100), 0)

    def get_reservation(self, obj):
        res = next(
            (r for r in obj.reservations.all() if r.status in TabaskiReservation.ACTIVE), None
        )
        return TabaskiReservationSerializer(res, context=self.context).data if res else None

    def validate(self, attrs):
        farm = self.context["farm"]
        animal = attrs.get("animal")
        if animal is not None:
            assert_same_farm(animal, farm=farm)
            if getattr(animal.species, "code", "") not in ("SHEEP", "GOAT"):
                raise serializers.ValidationError({"animal": "Choisissez un ovin ou un caprin."})
        return attrs
