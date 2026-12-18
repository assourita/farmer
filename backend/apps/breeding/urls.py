from django.urls import path

from . import views

urlpatterns = [
    path("plan/", views.PlannedActionListCreateView.as_view(), name="breeding-plan"),
    path("plan/summary/", views.PlanSummaryView.as_view(), name="breeding-plan-summary"),
    path("plan/<uuid:id>/", views.PlannedActionDetailView.as_view(), name="breeding-plan-detail"),
    path("batches/<uuid:batch_id>/plan/", views.RegeneratePlanView.as_view(), name="breeding-plan-regen"),
    path("costs/", views.CostListView.as_view(), name="breeding-costs"),
    path("batches/<uuid:batch_id>/economics/", views.BatchEconomicsView.as_view(), name="breeding-economics"),
    path("tabaski/summary/", views.TabaskiSummaryView.as_view(), name="tabaski-summary"),
    path("tabaski/rams/", views.TabaskiRamListCreateView.as_view(), name="tabaski-rams"),
    path("tabaski/rams/<uuid:id>/", views.TabaskiRamDetailView.as_view(), name="tabaski-ram-detail"),
    path("tabaski/reservations/", views.TabaskiReservationListCreateView.as_view(), name="tabaski-reservations"),
    path(
        "tabaski/reservations/<uuid:id>/",
        views.TabaskiReservationDetailView.as_view(),
        name="tabaski-reservation-detail",
    ),
]
