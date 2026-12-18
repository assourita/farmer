from datetime import date, timedelta

from django.http import HttpResponse
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.invoicing.models import Invoice
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import get_user_permission_codes
from apps.reports.accounting_export import render_accounting_csv
from apps.reports.pdf import build_invoice_pdf
from apps.reports.consolidation import owner_consolidation
from apps.reports.kpis import breeding_kpis, forecasts
from apps.reports.services import (
    commercial_summary,
    dashboard_bundle,
    finance_summary,
    inventory_summary,
    livestock_summary,
    owner_period_snapshot,
)


def visible_commercial(data: dict, codes: set[str]) -> dict:
    """Ventes et créances : sales.view. Achats et dettes : purchases.view."""
    if "finance.view" in codes:
        return data
    hidden = ()
    if "sales.view" not in codes:
        hidden += ("sales_", "customer_")
    if "purchases.view" not in codes:
        hidden += ("purchase_", "supplier_")
    return {k: v for k, v in data.items() if not k.startswith(hidden)}


class ReportDashboardView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "reports.view")

    def get(self, request):
        farm = get_request_farm(request)
        data = dashboard_bundle(farm=farm)
        codes = get_user_permission_codes(user=request.user, farm=farm)
        data["commercial"] = visible_commercial(data["commercial"], codes)
        if "finance.view" not in codes:
            # L'accueil de tous les rôles passe ici : pas de trésorerie sans le droit.
            data["finance"] = {"overdue_tasks": data["finance"]["overdue_tasks"]}
        return Response(data)


class ReportLivestockView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "animals.view")

    def get(self, request):
        farm = get_request_farm(request)
        return Response(livestock_summary(farm=farm))


class ReportInventoryView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "inventory.view")

    def get(self, request):
        farm = get_request_farm(request)
        return Response(inventory_summary(farm=farm))


class ReportCommercialView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "sales.view", "purchases.view")

    def get(self, request):
        farm = get_request_farm(request)
        codes = get_user_permission_codes(user=request.user, farm=farm)
        return Response(visible_commercial(commercial_summary(farm=farm), codes))


class ReportFinanceView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view",)

    def get(self, request):
        farm = get_request_farm(request)
        return Response(finance_summary(farm=farm))


class OwnerPeriodView(APIView):
    """Snapshot période pour le pilotage propriétaire (presets UI)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view",)

    def get(self, request):
        farm = get_request_farm(request)
        today = date.today()
        raw_from = request.query_params.get("from")
        raw_to = request.query_params.get("to")
        try:
            period_end = date.fromisoformat(str(raw_to)[:10]) if raw_to else today
            period_start = (
                date.fromisoformat(str(raw_from)[:10])
                if raw_from
                else period_end - timedelta(days=6)
            )
        except ValueError:
            return Response(
                {"detail": "Dates invalides (format YYYY-MM-DD)."}, status=400
            )
        if period_end < period_start:
            period_start, period_end = period_end, period_start
        return Response(
            owner_period_snapshot(
                farm=farm, period_start=period_start, period_end=period_end
            )
        )


def _period(request, default_days=30):
    today = date.today()
    raw_from = request.query_params.get("from")
    raw_to = request.query_params.get("to")
    end = date.fromisoformat(str(raw_to)[:10]) if raw_to else today
    start = (
        date.fromisoformat(str(raw_from)[:10])
        if raw_from
        else end - timedelta(days=default_days - 1)
    )
    if end < start:
        start, end = end, start
    if (end - start).days > 366:
        start = end - timedelta(days=366)
    return start, end


class BreedingKpiView(APIView):
    """Taux de ponte, mortalité, indice de consommation, coût par œuf, alertes."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "animals.view", "dashboard.view")

    def get(self, request):
        farm = get_request_farm(request)
        try:
            start, end = _period(request)
        except ValueError:
            return Response({"detail": "Dates invalides (format YYYY-MM-DD)."}, status=400)
        data = breeding_kpis(farm=farm, start=start, end=end)
        codes = get_user_permission_codes(user=request.user, farm=farm)
        if not codes & {"finance.view", "reports.view"}:
            for row in data["batches"]:
                for key in ("feed_cost_xof", "health_cost_xof", "cost_per_egg_xof", "cost_per_tray_xof"):
                    row.pop(key, None)
            for key in ("cost_per_egg_xof", "cost_per_tray_xof"):
                data["summary"].pop(key, None)
        return Response(data)


class ForecastView(APIView):
    """Jours d'aliment restants et trésorerie projetée à 30 jours."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("reports.view", "inventory.view", "finance.view")

    def get(self, request):
        farm = get_request_farm(request)
        data = forecasts(farm=farm)
        codes = get_user_permission_codes(user=request.user, farm=farm)
        if "finance.view" not in codes:
            data.pop("cash", None)
            data["alerts"] = [
                a for a in data["alerts"] if a["code"] not in {"cash_low_point", "receivable_overdue"}
            ]
        if not codes & {"inventory.view", "reports.view"}:
            data.pop("feed", None)
            data["alerts"] = [a for a in data["alerts"] if a["code"] != "feed_stock_days"]
        return Response(data)


class MonthlyReportPdfView(APIView):
    """Rapport mensuel PDF (indicateurs, finances, prévisions)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view", "reports.view")

    def get(self, request):
        from apps.reports.monthly import build_monthly_pdf, month_bounds

        farm = get_request_farm(request)
        try:
            start, end = month_bounds(request.query_params.get("month"))
        except (ValueError, TypeError):
            return Response({"detail": "Mois invalide (format AAAA-MM)."}, status=400)
        response = HttpResponse(build_monthly_pdf(farm=farm, start=start, end=end), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="rapport-{start:%Y-%m}.pdf"'
        return response


class OwnerConsolidationView(APIView):
    """KPI multi-fermes pour les sites où l’utilisateur est propriétaire."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = owner_consolidation(user=request.user)
        return Response(data)


class InvoicePdfView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("invoices.view", "invoices.manage")

    def get(self, request, id):
        farm = get_request_farm(request)
        try:
            invoice = (
                Invoice.objects.select_related("farm", "partner")
                .prefetch_related("items")
                .get(id=id, farm=farm)
            )
        except Invoice.DoesNotExist:
            return Response({"detail": "Facture introuvable."}, status=404)

        pdf_bytes = build_invoice_pdf(invoice=invoice)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = (
            f'attachment; filename="facture-{invoice.number}.pdf"'
        )
        return response


class AccountingExportCsvView(APIView):
    """Export CSV (Excel FR) : paiements, mouvements trésorerie, factures période."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("finance.view",)

    def get(self, request):
        farm = get_request_farm(request)
        today = date.today()
        raw_from = request.query_params.get("from")
        raw_to = request.query_params.get("to")
        try:
            period_end = date.fromisoformat(str(raw_to)[:10]) if raw_to else today
            period_start = (
                date.fromisoformat(str(raw_from)[:10])
                if raw_from
                else period_end.replace(day=1)
            )
        except ValueError:
            return Response(
                {"detail": "Dates invalides (format YYYY-MM-DD)."}, status=400
            )
        if period_end < period_start:
            period_start, period_end = period_end, period_start

        filename, payload = render_accounting_csv(
            farm=farm, period_start=period_start, period_end=period_end
        )
        response = HttpResponse(payload, content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response
