from django.urls import path

from .owner_report_views import (
    OwnerPeriodicReportDetailView,
    OwnerPeriodicReportListCreateView,
    OwnerPeriodicReportPdfView,
    OwnerPeriodicReportSubmitView,
)
from .views import (
    AccountingExportCsvView,
    BreedingKpiView,
    ForecastView,
    MonthlyReportPdfView,
    InvoicePdfView,
    OwnerConsolidationView,
    OwnerPeriodView,
    ReportCommercialView,
    ReportDashboardView,
    ReportFinanceView,
    ReportInventoryView,
    ReportLivestockView,
)

from apps.notifications.views import SharedInvoicePdfView

urlpatterns = [
    path(
        "invoices/shared/<str:token>/",
        SharedInvoicePdfView.as_view(),
        name="reports-invoice-shared",
    ),
    path("dashboard/", ReportDashboardView.as_view(), name="reports-dashboard"),
    path("livestock/", ReportLivestockView.as_view(), name="reports-livestock"),
    path("inventory/", ReportInventoryView.as_view(), name="reports-inventory"),
    path("commercial/", ReportCommercialView.as_view(), name="reports-commercial"),
    path("kpis/", BreedingKpiView.as_view(), name="reports-kpis"),
    path("monthly/pdf/", MonthlyReportPdfView.as_view(), name="reports-monthly-pdf"),
    path("forecasts/", ForecastView.as_view(), name="reports-forecasts"),
    path("finance/", ReportFinanceView.as_view(), name="reports-finance"),
    path("owner-period/", OwnerPeriodView.as_view(), name="reports-owner-period"),
    path(
        "consolidation/",
        OwnerConsolidationView.as_view(),
        name="reports-consolidation",
    ),
    path(
        "invoices/<uuid:id>/pdf/",
        InvoicePdfView.as_view(),
        name="reports-invoice-pdf",
    ),
    path(
        "accounting-export/",
        AccountingExportCsvView.as_view(),
        name="reports-accounting-export",
    ),
    path(
        "owner-reports/",
        OwnerPeriodicReportListCreateView.as_view(),
        name="owner-reports-list",
    ),
    path(
        "owner-reports/<uuid:id>/",
        OwnerPeriodicReportDetailView.as_view(),
        name="owner-reports-detail",
    ),
    path(
        "owner-reports/<uuid:id>/submit/",
        OwnerPeriodicReportSubmitView.as_view(),
        name="owner-reports-submit",
    ),
    path(
        "owner-reports/<uuid:id>/pdf/",
        OwnerPeriodicReportPdfView.as_view(),
        name="owner-reports-pdf",
    ),
]
