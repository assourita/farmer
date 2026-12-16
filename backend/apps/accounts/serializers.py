from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

User = get_user_model()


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
        )
        read_only_fields = ("id", "username", "is_platform_admin")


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
        user.set_password(password)
        user.save()
        return user
