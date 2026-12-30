from django.urls import path

from .views import (
    DecidePaymentView,
    MySubscriptionView,
    PlatformFarmDetailView,
    PlatformMemberPasswordView,
    PlatformTicketListView,
    PlatformTicketReplyView,
    CreateSubscriptionView,
    FarmAccessStatusView,
    GrantLifetimeView,
    LicenseListView,
    PaymentListView,
    PlanDetailView,
    PlanListCreateView,
    PlatformFarmListView,
    PlatformFarmStatusView,
    ReactivateSubscriptionView,
    RecordPaymentView,
    SeedPlansView,
    SubscriptionListView,
    SuspendSubscriptionView,
)

urlpatterns = [
    # Member-facing
    path("access/", FarmAccessStatusView.as_view(), name="saas-access"),
    path("mine/", MySubscriptionView.as_view(), name="saas-mine"),
    # Platform admin
    path("admin/farms/<uuid:id>/", PlatformFarmDetailView.as_view(), name="saas-farm-detail"),
    path(
        "admin/farms/<uuid:id>/members/<uuid:member_id>/reset-password/",
        PlatformMemberPasswordView.as_view(),
        name="saas-farm-member-password",
    ),
    path(
        "admin/payments/<uuid:id>/confirm/",
        DecidePaymentView.as_view(),
        name="saas-payment-confirm",
    ),
    path(
        "admin/payments/<uuid:id>/reject/",
        DecidePaymentView.as_view(accept=False),
        name="saas-payment-reject",
    ),
    path("admin/plans/", PlanListCreateView.as_view(), name="saas-plans"),
    path("admin/plans/seed/", SeedPlansView.as_view(), name="saas-plans-seed"),
    path("admin/plans/<uuid:id>/", PlanDetailView.as_view(), name="saas-plan-detail"),
    path("admin/farms/", PlatformFarmListView.as_view(), name="saas-farms"),
    path(
        "admin/farms/<uuid:id>/status/",
        PlatformFarmStatusView.as_view(),
        name="saas-farm-status",
    ),
    path("admin/tickets/", PlatformTicketListView.as_view(), name="saas-tickets"),
    path(
        "admin/tickets/<uuid:id>/reply/",
        PlatformTicketReplyView.as_view(),
        name="saas-ticket-reply",
    ),
    path("admin/licenses/", LicenseListView.as_view(), name="saas-licenses"),
    path(
        "admin/licenses/lifetime/",
        GrantLifetimeView.as_view(),
        name="saas-grant-lifetime",
    ),
    path(
        "admin/subscriptions/",
        SubscriptionListView.as_view(),
        name="saas-subscriptions",
    ),
    path(
        "admin/subscriptions/create/",
        CreateSubscriptionView.as_view(),
        name="saas-subscription-create",
    ),
    path(
        "admin/subscriptions/suspend/",
        SuspendSubscriptionView.as_view(),
        name="saas-subscription-suspend",
    ),
    path(
        "admin/subscriptions/reactivate/",
        ReactivateSubscriptionView.as_view(),
        name="saas-subscription-reactivate",
    ),
    path("admin/payments/", PaymentListView.as_view(), name="saas-payments"),
    path(
        "admin/payments/record/",
        RecordPaymentView.as_view(),
        name="saas-payment-record",
    ),
]
