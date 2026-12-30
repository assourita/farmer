from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, serializers
from rest_framework.exceptions import Throttled
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .passwords import email_enabled, request_reset, user_from_reset_link
from .security import (
    PasswordResetThrottle,
    SignupOpenOrPlatformAdmin,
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
    TwoFactorDisableSerializer,
    TwoFactorSetupSerializer,
    TwoFactorVerifySerializer,
    UserSerializer,
    check_new_password,
    username_for_login,
)
from .twofactor import (
    ChallengeError,
    resend_allowed,
    start_challenge,
    user_from_challenge,
    verify_challenge,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [SignupOpenOrPlatformAdmin]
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
        username = username_for_login(str(request.data.get("username") or "").strip())
        wait = login_wait_seconds(username, client_ip(request))
        if wait:
            raise Throttled(
                wait=wait, detail="Trop de tentatives de connexion."
            )
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError as exc:
            raise InvalidToken(exc.args[0]) from exc
        user = serializer.user
        if user.two_factor_enabled:
            # Mot de passe correct : les jetons ne partent qu'après le code.
            return Response({"two_factor_required": True, **start_challenge(user)})
        return Response(serializer.validated_data)


def _tokens_for(user) -> dict:
    refresh = LoginTokenObtainPairSerializer.get_token(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "must_change_password": user.must_change_password,
    }


class TwoFactorVerifyView(APIView):
    """Second temps de la connexion : échange le code contre les jetons."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = TwoFactorVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user_id = verify_challenge(
                serializer.validated_data["challenge"], serializer.validated_data["code"]
            )
        except ChallengeError as exc:
            raise serializers.ValidationError({"detail": str(exc)}) from exc
        user = User.objects.filter(pk=user_id, is_active=True).first()
        if user is None:
            raise serializers.ValidationError({"detail": "Compte désactivé."})
        from django.contrib.auth.models import update_last_login

        update_last_login(None, user)
        return Response(_tokens_for(user))


class TwoFactorResendView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        challenge = str(request.data.get("challenge") or "")
        user, purpose = user_from_challenge(challenge)
        if user is None:
            raise serializers.ValidationError({"detail": "Code expiré. Reconnectez-vous."})
        if not resend_allowed(challenge):
            raise Throttled(wait=30, detail="Patientez avant de redemander un code.")
        return Response(start_challenge(user, purpose or "login"))


class TwoFactorSetupView(APIView):
    """Étape 1 de l'activation : enregistre le numéro et envoie un code."""

    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = TwoFactorSetupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        phone = (serializer.validated_data.get("phone") or "").strip()
        if phone:
            user.phone = phone
        if not user.phone:
            raise serializers.ValidationError(
                {"phone": "Indiquez le numéro qui recevra les codes."}
            )
        user.two_factor_channel = serializer.validated_data["channel"]
        user.save(update_fields=["phone", "two_factor_channel"])
        return Response(start_challenge(user, purpose="setup"))


class TwoFactorConfirmView(APIView):
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = TwoFactorVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user_id = verify_challenge(
                serializer.validated_data["challenge"],
                serializer.validated_data["code"],
                purpose="setup",
            )
        except ChallengeError as exc:
            raise serializers.ValidationError({"detail": str(exc)}) from exc
        if user_id != str(request.user.pk):
            raise serializers.ValidationError({"detail": "Code invalide."})
        request.user.two_factor_enabled = True
        request.user.save(update_fields=["two_factor_enabled"])
        return Response(UserSerializer(request.user).data)


class TwoFactorDisableView(APIView):
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = TwoFactorDisableSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not request.user.check_password(serializer.validated_data["password"]):
            raise serializers.ValidationError(
                {"detail": "Le mot de passe est incorrect."}
            )
        request.user.two_factor_enabled = False
        request.user.save(update_fields=["two_factor_enabled"])
        return Response(UserSerializer(request.user).data)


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
