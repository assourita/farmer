from django.urls import path

from .views import ProductCategoryListCreateView, ProductDetailView, ProductListCreateView

urlpatterns = [
    path("categories/", ProductCategoryListCreateView.as_view(), name="product-categories"),
    path("products/", ProductListCreateView.as_view(), name="products-list"),
    path("products/<uuid:id>/", ProductDetailView.as_view(), name="products-detail"),
]
