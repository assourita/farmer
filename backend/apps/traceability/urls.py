from django.urls import path

from .views import (
    TraceCertificateDetailView,
    TraceCertificateListCreateView,
    TraceCertificatePdfView,
    TraceDossierView,
    TraceLookupView,
)

urlpatterns = [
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
