from rest_framework import serializers

from apps.farms.models import Farm
from apps.farms.serializers import FarmSerializer

from .models import License, Subscription, SubscriptionPayment, SubscriptionPlan
from .services import (
    create_subscription_for_farm,
    grant_lifetime_license,
    reactivate_subscription,
    record_subscription_payment,
    suspend_subscription,
)


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = (
            "id",
            "code",
            "name",
            "description",
            "billing_period",
            "price_xof",
            "currency",
            "grace_period_days",
            "max_users",
            "max_animals",
            "features",
            "is_active",
            "sort_order",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class LicenseSerializer(serializers.ModelSerializer):
    farm = FarmSerializer(read_only=True)

    class Meta:
        model = License
        fields = (
            "id",
            "farm",
            "license_type",
            "status",
            "starts_at",
            "ends_at",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = SubscriptionPlanSerializer(read_only=True)
    farm_id = serializers.UUIDField(source="farm.id", read_only=True)
    farm_name = serializers.CharField(source="farm.name", read_only=True)

    class Meta:
        model = Subscription
        fields = (
            "id",
            "farm_id",
            "farm_name",
            "plan",
            "status",
            "starts_at",
            "ends_at",
            "grace_ends_at",
            "auto_renew",
            "cancelled_at",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class SubscriptionPaymentSerializer(serializers.ModelSerializer):
    farm_name = serializers.CharField(source="farm.name", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True, default=None)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    method_label = serializers.CharField(source="get_method_display", read_only=True)

    class Meta:
        model = SubscriptionPayment
        fields = (
            "id",
            "farm",
            "farm_name",
            "subscription",
            "plan",
            "plan_name",
            "duration_days",
            "status_label",
            "method_label",
            "amount_xof",
            "currency",
            "method",
            "status",
            "paid_at",
            "reference",
            "notes",
            "created_at",
        )
        read_only_fields = ("id", "status", "created_at")


class GrantLifetimeSerializer(serializers.Serializer):
    farm_id = serializers.UUIDField()
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def create(self, validated_data):
        farm = Farm.objects.get(pk=validated_data["farm_id"])
        return grant_lifetime_license(
            farm=farm,
            user=self.context["request"].user,
            notes=validated_data.get("notes", ""),
        )


class CreateSubscriptionSerializer(serializers.Serializer):
    farm_id = serializers.UUIDField()
    plan_id = serializers.UUIDField()
    duration_days = serializers.IntegerField(required=False, min_value=1)

    def create(self, validated_data):
        farm = Farm.objects.get(pk=validated_data["farm_id"])
        plan = SubscriptionPlan.objects.get(pk=validated_data["plan_id"])
        return create_subscription_for_farm(
            farm=farm,
            plan=plan,
            duration_days=validated_data.get("duration_days"),
            user=self.context["request"].user,
        )


class RecordPaymentSerializer(serializers.Serializer):
    farm_id = serializers.UUIDField()
    amount_xof = serializers.DecimalField(max_digits=14, decimal_places=0)
    method = serializers.ChoiceField(
        choices=SubscriptionPayment.Method.choices,
        default=SubscriptionPayment.Method.CASH,
    )
    subscription_id = serializers.UUIDField(required=False)
    plan_id = serializers.UUIDField(required=False)
    reference = serializers.CharField(required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def create(self, validated_data):
        farm = Farm.objects.get(pk=validated_data["farm_id"])
        subscription = None
        plan = None
        if validated_data.get("subscription_id"):
            subscription = Subscription.objects.get(pk=validated_data["subscription_id"])
        if validated_data.get("plan_id"):
            plan = SubscriptionPlan.objects.get(pk=validated_data["plan_id"])
        return record_subscription_payment(
            farm=farm,
            amount_xof=validated_data["amount_xof"],
            method=validated_data["method"],
            subscription=subscription,
            plan=plan,
            reference=validated_data.get("reference", ""),
            notes=validated_data.get("notes", ""),
            user=self.context["request"].user,
        )


class SubscriptionActionSerializer(serializers.Serializer):
    subscription_id = serializers.UUIDField()
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    extend_days = serializers.IntegerField(required=False, min_value=1, default=30)

    def suspend(self):
        subscription = Subscription.objects.select_related("farm").get(
            pk=self.validated_data["subscription_id"]
        )
        return suspend_subscription(
            subscription=subscription,
            user=self.context["request"].user,
            reason=self.validated_data.get("reason", ""),
        )

    def reactivate(self):
        subscription = Subscription.objects.select_related("farm", "plan").get(
            pk=self.validated_data["subscription_id"]
        )
        return reactivate_subscription(
            subscription=subscription,
            extend_days=self.validated_data.get("extend_days", 30),
            user=self.context["request"].user,
        )


class PlatformFarmSerializer(serializers.ModelSerializer):
    license_type = serializers.SerializerMethodField()
    license_status = serializers.SerializerMethodField()
    has_saas_access = serializers.SerializerMethodField()

    class Meta:
        model = Farm
        fields = (
            "id",
            "name",
            "slug",
            "city",
            "region",
            "status",
            "phone",
            "owner_full_name",
            "has_lifetime_license",
            "license_type",
            "license_status",
            "has_saas_access",
            "created_at",
        )

    def get_license_type(self, obj):
        try:
            return obj.license.license_type
        except License.DoesNotExist:
            return None

    def get_license_status(self, obj):
        try:
            return obj.license.status
        except License.DoesNotExist:
            return None

    def get_has_saas_access(self, obj):
        from .services import farm_has_saas_access

        return farm_has_saas_access(obj)


class RenewalRequestSerializer(serializers.Serializer):
    plan = serializers.PrimaryKeyRelatedField(queryset=SubscriptionPlan.objects.all())
    periods = serializers.IntegerField(min_value=1, max_value=24, default=1)
    method = serializers.ChoiceField(choices=SubscriptionPayment.Method.choices)
    reference = serializers.CharField(required=False, allow_blank=True, default="")
