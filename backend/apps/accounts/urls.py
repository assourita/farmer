from django.urls import path

from .views import (
    LoginView,
    MeView,
    PasswordChangeView,
    PasswordForgotView,
    PasswordResetView,
    RefreshTokenView,
    RegisterView,
    TwoFactorConfirmView,
    TwoFactorDisableView,
    TwoFactorResendView,
    TwoFactorSetupView,
    TwoFactorVerifyView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("refresh/", RefreshTokenView.as_view(), name="auth-refresh"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("password/forgot/", PasswordForgotView.as_view(), name="password-forgot"),
    path("password/reset/", PasswordResetView.as_view(), name="password-reset"),
    path("password/change/", PasswordChangeView.as_view(), name="password-change"),
    path("login/verify/", TwoFactorVerifyView.as_view(), name="auth-2fa-verify"),
    path("login/resend/", TwoFactorResendView.as_view(), name="auth-2fa-resend"),
    path("2fa/setup/", TwoFactorSetupView.as_view(), name="auth-2fa-setup"),
    path("2fa/confirm/", TwoFactorConfirmView.as_view(), name="auth-2fa-confirm"),
    path("2fa/disable/", TwoFactorDisableView.as_view(), name="auth-2fa-disable"),
]
