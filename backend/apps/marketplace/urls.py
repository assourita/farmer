from django.urls import path

from . import views

urlpatterns = [
    path("", views.PublicListingListView.as_view(), name="market-public"),
    path("listings/<uuid:id>/", views.PublicListingDetailView.as_view(), name="market-public-detail"),
    path("listings/<uuid:id>/offers/", views.PublicOfferCreateView.as_view(), name="market-public-offer"),
    path("mine/", views.ListingListCreateView.as_view(), name="market-mine"),
    path("mine/<uuid:id>/", views.ListingDetailView.as_view(), name="market-mine-detail"),
    path("mine/<uuid:id>/offers/", views.ListingOffersView.as_view(), name="market-mine-offers"),
    path("offers/<uuid:id>/decision/", views.OfferDecisionView.as_view(), name="market-offer-decision"),
]
