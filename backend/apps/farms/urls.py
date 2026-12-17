from django.urls import path

from .views import (
    ActiveFarmView,
    FarmCreateView,
    FarmDetailView,
    FarmMemberDetailView,
    FarmMemberPasswordView,
    FarmMembersView,
    FarmOnboardView,
    FarmRolesView,
    FarmSettingsView,
    MyFarmsView,
)

urlpatterns = [
    path("onboard/", FarmOnboardView.as_view(), name="farms-onboard"),
    path("mine/", MyFarmsView.as_view(), name="farms-mine"),
    path("active/", ActiveFarmView.as_view(), name="farms-active"),
    path("settings/", FarmSettingsView.as_view(), name="farms-settings"),
    path("roles/", FarmRolesView.as_view(), name="farms-roles"),
    path("members/", FarmMembersView.as_view(), name="farms-members"),
    path("members/<uuid:id>/", FarmMemberDetailView.as_view(), name="farms-member-detail"),
    path(
        "members/<uuid:id>/reset-password/",
        FarmMemberPasswordView.as_view(),
        name="farms-member-password",
    ),
    path("", FarmCreateView.as_view(), name="farms-create"),
    path("<uuid:id>/", FarmDetailView.as_view(), name="farms-detail"),
]
