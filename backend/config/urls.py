from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


def healthz(_request):
    """Liveness for Render — must stay 200 even if Postgres is down."""
    import os

    return JsonResponse(
        {
            "ok": True,
            "service": "farm-manager-api",
            "commit": (os.getenv("RENDER_GIT_COMMIT") or "")[:7],
        }
    )


def readyz(_request):
    import os

    from django.conf import settings
    from django.db import connection

    host = settings.DATABASES.get("default", {}).get("HOST", "")
    commit = (os.getenv("RENDER_GIT_COMMIT") or "")[:7]
    try:
        connection.ensure_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        from django.contrib.auth import get_user_model

        users = get_user_model().objects.count()
        demo = get_user_model().objects.filter(username="prop.ferme").exists()
        return JsonResponse(
            {
                "ok": True,
                "db": "ok",
                "host": host,
                "commit": commit,
                "users": users,
                "demo": demo,
            }
        )
    except Exception as exc:  # noqa: BLE001
        return JsonResponse(
            {"ok": False, "db": str(exc)[:240], "host": host, "commit": commit},
            status=503,
        )


urlpatterns = [
    path("healthz/", healthz, name="healthz"),
    path("readyz/", readyz, name="readyz"),
    path("admin/", admin.site.urls),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/farms/", include("apps.farms.urls")),
    path("api/saas/", include("apps.subscriptions.urls")),
    path("api/species/", include("apps.species.urls")),
    path("api/animals/", include("apps.livestock.urls")),
    path("api/batches/", include("apps.batches.urls")),
    path("api/eggs/", include("apps.eggs.urls")),
    path("api/movements/", include("apps.movements.urls")),
    path("api/health/", include("apps.health.urls")),
    path("api/facilities/", include("apps.facilities.urls")),
    path("api/inventory/", include("apps.inventory.urls")),
    path("api/employees/", include("apps.employees.urls")),
    path("api/tasks/", include("apps.tasks.urls")),
    path("api/partners/", include("apps.partners.urls")),
    path("api/catalog/", include("apps.catalog.urls")),
    path("api/purchasing/", include("apps.purchasing.urls")),
    path("api/sales/", include("apps.sales.urls")),
    path("api/deliveries/", include("apps.deliveries.urls")),
    path("api/invoices/", include("apps.invoicing.urls")),
    path("api/payments/", include("apps.payments.urls")),
    path("api/treasury/", include("apps.treasury.urls")),
    path("api/sync/", include("apps.synchronization.urls")),
    path("api/reports/", include("apps.reports.urls")),
    path("api/audit/", include("apps.audit.urls")),
    path("api/traceability/", include("apps.traceability.urls")),
    path("api/support/", include("apps.support.urls")),
]
