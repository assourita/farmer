from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


def check_new_password(password: str, user) -> None:
    try:
        validate_password(password, user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": exc.messages}) from exc


def username_for_login(login: str) -> str:
    """Identifiant du compte qui porte cette adresse, si elle est à un seul compte."""
    if "@" not in login or User.objects.filter(username=login).exists():
        return login
    names = list(
        User.objects.filter(email__iexact=login, is_active=True).values_list(
            "username", flat=True
        )[:2]
    )
    return names[0] if len(names) == 1 else login


class LoginTokenObtainPairSerializer(TokenObtainPairSerializer):
    """UUID pk : PyJWT refuse un UUID brut → 500 au login."""

    @classmethod
    def get_token(cls, user):
        from rest_framework_simplejwt.settings import api_settings

        token = super().get_token(user)
        token[api_settings.USER_ID_CLAIM] = str(
            getattr(user, api_settings.USER_ID_FIELD)
        )
        return token

    def validate(self, attrs):
        # L'adresse e-mail marche aussi bien que l'identifiant.
        login = str(attrs.get(self.username_field) or "").strip()
        attrs[self.username_field] = username_for_login(login)
        data = super().validate(attrs)
        from apps.permissions.services import lost_access_with_role

        if lost_access_with_role(self.user):
            raise PermissionDenied(
                "FarmManager est réservé au propriétaire, au gérant et aux coursiers "
                "de la ferme. Ce compte n’a plus accès : adressez-vous au propriétaire."
            )
        data["must_change_password"] = self.user.must_change_password
        return data


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone",
            "is_platform_admin",
            "must_change_password",
            "two_factor_enabled",
            "two_factor_channel",
            "two_factor_suggested",
        )
        read_only_fields = (
            "id",
            "username",
            "is_platform_admin",
            "must_change_password",
            "two_factor_enabled",
            "two_factor_channel",
        )

    two_factor_suggested = serializers.SerializerMethodField()

    def get_two_factor_suggested(self, user) -> bool:
        from .twofactor import should_suggest

        return should_suggest(user)


class ProfileUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("email", "first_name", "last_name", "phone")


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = (
            "username",
            "email",
            "password",
            "first_name",
            "last_name",
            "phone",
        )

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        check_new_password(password, user)
        user.set_password(password)
        user.save()
        return user


class PasswordForgotSerializer(serializers.Serializer):
    identifier = serializers.CharField(max_length=254)


class PasswordResetSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=128)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=128, trim_whitespace=False)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class TwoFactorVerifySerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=512)
    code = serializers.CharField(max_length=12)


class TwoFactorSetupSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    channel = serializers.ChoiceField(choices=["SMS", "WHATSAPP"], default="WHATSAPP")


class TwoFactorDisableSerializer(serializers.Serializer):
    password = serializers.CharField(max_length=128, trim_whitespace=False)
