from django.urls import path

from .views import (
    CancelView,
    CloseView,
    CourierListView,
    DeliverView,
    IncidentView,
    MissionDetailView,
    MissionListCreateView,
    MissionSummaryView,
    PickUpView,
)

urlpatterns = [
    path("", MissionListCreateView.as_view(), name="missions-list"),
    path("couriers/", CourierListView.as_view(), name="missions-couriers"),
    path("summary/", MissionSummaryView.as_view(), name="missions-summary"),
    path("<uuid:id>/", MissionDetailView.as_view(), name="missions-detail"),
    path("<uuid:id>/pickup/", PickUpView.as_view(), name="missions-pickup"),
    path("<uuid:id>/deliver/", DeliverView.as_view(), name="missions-deliver"),
    path("<uuid:id>/incident/", IncidentView.as_view(), name="missions-incident"),
    path("<uuid:id>/close/", CloseView.as_view(), name="missions-close"),
    path("<uuid:id>/cancel/", CancelView.as_view(), name="missions-cancel"),
]
