from django.urls import path

from .views import PartnerContactListCreateView, PartnerDetailView, PartnerListCreateView

urlpatterns = [
    path("", PartnerListCreateView.as_view(), name="partners-list"),
    path("contacts/", PartnerContactListCreateView.as_view(), name="partner-contacts"),
    path("<uuid:id>/", PartnerDetailView.as_view(), name="partners-detail"),
]
