from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, serializers
from rest_framework.exceptions import Throttled
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .passwords import email_enabled, request_reset, user_from_reset_link
from .security import (
    PasswordResetThrottle,
    SignupThrottle,
    client_ip,
    login_wait_seconds,
)
from .serializers import (
    LoginTokenObtainPairSerializer,
    PasswordChangeSerializer,
    PasswordForgotSerializer,
    PasswordResetSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    UserSerializer,
    check_new_password,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [SignupThrottle]


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            request.user, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


class LoginView(TokenObtainPairView):
    permission_classes = [permissions.AllowAny]
    serializer_class = LoginTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        username = str(request.data.get("username") or "")
        wait = login_wait_seconds(username, client_ip(request))
        if wait:
            raise Throttled(
                wait=wait, detail="Trop de tentatives de connexion."
            )
        return super().post(request, *args, **kwargs)


class RefreshTokenView(TokenRefreshView):
    permission_classes = [permissions.AllowAny]


def _save_new_password(user, password: str) -> None:
    check_new_password(password, user)
    user.set_password(password)
    user.must_change_password = False
    user.save(update_fields=["password", "must_change_password"])


class PasswordForgotView(APIView):
    """Même réponse que le compte existe ou non."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = PasswordForgotSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_reset(serializer.validated_data["identifier"])
        return Response({"email_enabled": email_enabled()})


class PasswordResetView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = PasswordResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = user_from_reset_link(data["uid"], data["token"])
        if user is None:
            raise serializers.ValidationError(
                {"detail": "Ce lien est expiré ou a déjà servi. Demandez-en un nouveau."}
            )
        _save_new_password(user, data["password"])
        return Response({"username": user.username})


class PasswordChangeView(APIView):
    """Change le mot de passe et renvoie une session neuve (les autres tombent)."""

    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if not request.user.check_password(data["current_password"]):
            raise serializers.ValidationError(
                {"detail": "Le mot de passe actuel est incorrect."}
            )
        if data["password"] == data["current_password"]:
            raise serializers.ValidationError(
                {"detail": "Choisissez un mot de passe différent de l'actuel."}
            )
        _save_new_password(request.user, data["password"])
        refresh = LoginTokenObtainPairSerializer.get_token(request.user)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh)})
