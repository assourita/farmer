from django.urls import path

from .views import (
    BackupDetailView,
    BackupDownloadView,
    BackupListCreateView,
    BackupRestoreView,
    NotificationListView,
    NotificationMarkReadView,
    NotificationSyncView,
    PushDeviceRegisterView,
    SupportTicketListCreateView,
    SupportTicketReplyView,
)

urlpatterns = [
    path("backups/", BackupListCreateView.as_view(), name="support-backups"),
    path("backups/<uuid:id>/", BackupDetailView.as_view(), name="support-backup-detail"),
    path(
        "backups/<uuid:id>/download/",
        BackupDownloadView.as_view(),
        name="support-backup-download",
    ),
    path(
        "backups/<uuid:id>/restore/",
        BackupRestoreView.as_view(),
        name="support-backup-restore",
    ),
    path("tickets/", SupportTicketListCreateView.as_view(), name="support-tickets"),
    path(
        "tickets/<uuid:id>/reply/",
        SupportTicketReplyView.as_view(),
        name="support-ticket-reply",
    ),
    path("devices/", PushDeviceRegisterView.as_view(), name="support-push-devices"),
    path("notifications/", NotificationListView.as_view(), name="support-notifications"),
    path(
        "notifications/sync/",
        NotificationSyncView.as_view(),
        name="support-notifications-sync",
    ),
    path(
        "notifications/read/",
        NotificationMarkReadView.as_view(),
        name="support-notifications-read-all",
    ),
    path(
        "notifications/<uuid:id>/read/",
        NotificationMarkReadView.as_view(),
        name="support-notification-read",
    ),
]
