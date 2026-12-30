from rest_framework import serializers

from apps.catalog.models import Product
from apps.partners.models import BusinessPartner
from apps.sales.models import SalesOrder

from .models import DeliveryMission, MissionEvent, MissionLine


def person(user) -> str:
    return (user.get_full_name() or user.username) if user else ""


class MissionLineSerializer(serializers.ModelSerializer):
    product_type = serializers.CharField(source="product.product_type", read_only=True)

    class Meta:
        model = MissionLine
        fields = (
            "id",
            "product",
            "product_type",
            "label",
            "unit",
            "unit_price_xof",
            "quantity_planned",
            "quantity_picked_up",
            "quantity_delivered",
            "quantity_returned",
            "quantity_lost",
            "loss_reason",
        )


class MissionEventSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = MissionEvent
        fields = ("id", "kind", "kind_label", "happened_at", "user_name", "note", "photo")

    def get_user_name(self, obj):
        return person(obj.user)


class MissionSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    courier_name = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    order_number = serializers.CharField(
        source="sales_order.number", read_only=True, default=None
    )
    invoice_number = serializers.CharField(
        source="invoice.number", read_only=True, default=None
    )
    assigned_by_name = serializers.SerializerMethodField()
    closed_by_name = serializers.SerializerMethodField()
    has_incident = serializers.SerializerMethodField()
    lines = MissionLineSerializer(many=True, read_only=True)
    events = MissionEventSerializer(many=True, read_only=True)

    class Meta:
        model = DeliveryMission
        fields = (
            "id",
            "number",
            "status",
            "status_label",
            "courier",
            "courier_name",
            "customer",
            "customer_name",
            "sales_order",
            "order_number",
            "invoice",
            "invoice_number",
            "scheduled_for",
            "address",
            "contact_phone",
            "instructions",
            "assigned_by_name",
            "picked_up_at",
            "delivered_at",
            "receiver_name",
            "cash_collected_xof",
            "closed_at",
            "closed_by_name",
            "has_incident",
            "lines",
            "events",
            "created_at",
        )

    def get_courier_name(self, obj):
        return person(obj.courier)

    def get_assigned_by_name(self, obj):
        return person(obj.assigned_by)

    def get_closed_by_name(self, obj):
        return person(obj.closed_by)

    def get_has_incident(self, obj):
        return any(e.kind == MissionEvent.Kind.INCIDENT for e in obj.events.all()) or any(
            line.quantity_lost > 0 for line in obj.lines.all()
        )


class MissionLineInput(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    quantity = serializers.DecimalField(max_digits=14, decimal_places=3)
    unit_price_xof = serializers.DecimalField(
        max_digits=14, decimal_places=0, min_value=0, required=False, allow_null=True
    )


class MissionCreateSerializer(serializers.Serializer):
    courier = serializers.UUIDField()
    customer = serializers.PrimaryKeyRelatedField(
        queryset=BusinessPartner.objects.all(), required=False, allow_null=True
    )
    sales_order = serializers.PrimaryKeyRelatedField(
        queryset=SalesOrder.objects.all(), required=False, allow_null=True
    )
    lines = MissionLineInput(many=True, required=False)
    scheduled_for = serializers.DateField(required=False)
    address = serializers.CharField(required=False, allow_blank=True, max_length=255)
    contact_phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    instructions = serializers.CharField(required=False, allow_blank=True, max_length=1000)
