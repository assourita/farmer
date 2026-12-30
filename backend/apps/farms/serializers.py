from django.utils.text import slugify
from rest_framework import serializers

from apps.permissions.catalog import ACTIVE_ROLE_CODES
from apps.permissions.models import Role
from apps.permissions.services import membership_role_codes

from .models import Farm, FarmMembership, FarmSettings


class FarmSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = FarmSettings
        fields = (
            "currency",
            "language",
            "country",
            "timezone",
            "date_format",
            "payment_methods",
            "invoice_numbering_auto",
            "quote_numbering_auto",
            "eggs_per_tray",
        )

    def validate_eggs_per_tray(self, value):
        if value is None or int(value) < 1:
            raise serializers.ValidationError("Au moins 1 œuf par plateau.")
        return int(value)

    def validate_payment_methods(self, value):
        from apps.farms.regional import validate_payment_methods_list

        try:
            return validate_payment_methods_list(value or [])
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

    def validate_currency(self, value):
        return (value or "XOF").upper()[:8]

    def validate_country(self, value):
        return (value or "ML").upper()[:2]

    def validate_date_format(self, value):
        allowed = {"DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"}
        fmt = (value or "DD/MM/YYYY").upper()
        if fmt not in allowed:
            raise serializers.ValidationError(
                "Formats acceptés : DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD."
            )
        return fmt


class FarmSerializer(serializers.ModelSerializer):
    settings = FarmSettingsSerializer(read_only=True)

    class Meta:
        model = Farm
        fields = (
            "id",
            "name",
            "slug",
            "code",
            "description",
            "exploitation_type",
            "founded_at",
            "address",
            "country",
            "region",
            "cercle",
            "commune",
            "locality",
            "city",
            "latitude",
            "longitude",
            "area_value",
            "area_unit",
            "phone",
            "email",
            "manager_name",
            "owner_full_name",
            "owner_phone",
            "owner_phone_secondary",
            "owner_email",
            "owner_address",
            "owner_kind",
            "company_name",
            "legal_rep_name",
            "registration_number",
            "tax_id",
            "species",
            "approx_animals",
            "buildings_total",
            "buildings_livestock",
            "workers_count",
            "activities_primary",
            "activities_secondary",
            "status",
            "has_lifetime_license",
            "settings",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "slug",
            "code",
            "status",
            "has_lifetime_license",
            "created_at",
            "updated_at",
        )


class FarmCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Farm
        fields = (
            "name",
            "description",
            "address",
            "region",
            "city",
            "latitude",
            "longitude",
            "phone",
            "email",
            "manager_name",
        )

    def create(self, validated_data):
        from .onboarding import _unique_code, _unique_slug

        farm = Farm.objects.create(
            slug=_unique_slug(validated_data["name"]),
            code=_unique_code(),
            **validated_data,
        )
        FarmSettings.objects.get_or_create(farm=farm)
        return farm


class StaffAccountSerializer(serializers.Serializer):
    username = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(required=False, allow_blank=True, write_only=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    first_name = serializers.CharField(required=False, allow_blank=True)
    last_name = serializers.CharField(required=False, allow_blank=True)
    phone = serializers.CharField(required=False, allow_blank=True)


class FarmOnboardSerializer(serializers.Serializer):
    general = serializers.DictField()
    owner = serializers.DictField()
    location = serializers.DictField()
    characteristics = serializers.DictField(required=False)
    staff = serializers.DictField()
    regional = serializers.DictField(required=False)

    def validate_general(self, value):
        if not (value.get("name") or "").strip():
            raise serializers.ValidationError({"name": "Obligatoire."})
        return value

    def validate_owner(self, value):
        if not (value.get("owner_full_name") or "").strip():
            raise serializers.ValidationError({"owner_full_name": "Obligatoire."})
        if not (value.get("owner_phone") or "").strip():
            raise serializers.ValidationError({"owner_phone": "Obligatoire."})
        return value

    def validate_location(self, value):
        if not (value.get("region") or "").strip():
            raise serializers.ValidationError({"region": "Obligatoire."})
        return value

    def validate_staff(self, value):
        owner = value.get("owner") or {}
        if not (owner.get("username") or "").strip():
            raise serializers.ValidationError(
                {"owner": "Compte propriétaire obligatoire."}
            )
        if not value.get("manager_same_as_owner"):
            manager = value.get("manager") or {}
            if not (manager.get("username") or "").strip():
                raise serializers.ValidationError(
                    {"manager": "Compte gérant obligatoire (ou cocher « même personne »)."}
                )
        return value


class FarmMembershipSerializer(serializers.ModelSerializer):
    farm = FarmSerializer(read_only=True)
    role_code = serializers.CharField(source="role.code", read_only=True)
    role_name = serializers.CharField(source="role.name", read_only=True)
    role_codes = serializers.SerializerMethodField()
    roles = serializers.SerializerMethodField()
    can_approve_financial = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    user_label = serializers.SerializerMethodField()

    class Meta:
        model = FarmMembership
        fields = (
            "id",
            "farm",
            "user_id",
            "username",
            "user_label",
            "role_code",
            "role_name",
            "role_codes",
            "roles",
            "can_approve_financial",
            "permissions",
            "is_active",
            "is_default",
            "created_at",
        )

    def get_role_codes(self, obj):
        return sorted(membership_role_codes(obj))

    def get_roles(self, obj):
        by_code = {}
        if obj.role_id:
            by_code[obj.role.code] = {
                "code": obj.role.code,
                "name": obj.role.name,
                "can_approve_financial": obj.role.can_approve_financial,
            }
        for r in obj.roles.all():
            by_code[r.code] = {
                "code": r.code,
                "name": r.name,
                "can_approve_financial": r.can_approve_financial,
            }
        return list(by_code.values())

    def get_can_approve_financial(self, obj):
        return Role.SystemCode.OWNER in membership_role_codes(obj)

    def get_permissions(self, obj):
        codes = set()
        if obj.role_id and obj.role.code in ACTIVE_ROLE_CODES:
            codes.update(obj.role.permissions.values_list("code", flat=True))
        for r in obj.roles.all():
            if r.code in ACTIVE_ROLE_CODES:
                codes.update(r.permissions.values_list("code", flat=True))
        return sorted(codes)

    def get_user_label(self, obj):
        u = obj.user
        name = f"{u.first_name} {u.last_name}".strip()
        return name or u.username
