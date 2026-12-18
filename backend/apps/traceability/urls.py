from django.urls import path

from .public import PublicVerifyView, ResolveQrView, VerifyLinkView, VerifyQrView
from .views import (
    TraceCertificateDetailView,
    TraceCertificateListCreateView,
    TraceCertificatePdfView,
    TraceDossierView,
    TraceLookupView,
)

urlpatterns = [
    path("resolve/", ResolveQrView.as_view(), name="trace-resolve-qr"),
    path("verify/<str:token>/", PublicVerifyView.as_view(), name="trace-public-verify"),
    path("animals/<uuid:id>/verify-link/", VerifyLinkView.as_view(), name="trace-verify-link"),
    path("animals/<uuid:id>/verify-qr.svg", VerifyQrView.as_view(), name="trace-verify-qr"),
    path("lookup/", TraceLookupView.as_view(), name="trace-lookup"),
    path("dossier/", TraceDossierView.as_view(), name="trace-dossier"),
    path(
        "certificates/",
        TraceCertificateListCreateView.as_view(),
        name="trace-certificates",
    ),
    path(
        "certificates/<uuid:id>/",
        TraceCertificateDetailView.as_view(),
        name="trace-certificate-detail",
    ),
    path(
        "certificates/<uuid:id>/pdf/",
        TraceCertificatePdfView.as_view(),
        name="trace-certificate-pdf",
    ),
]
