from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from apps.common.api import FarmQuerysetMixin
from apps.permissions.rbac import HasFarmPermission

from .models import Product, ProductCategory
from .serializers import ProductCategorySerializer, ProductSerializer


class ProductCategoryListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("catalog.manage", "sales.view", "sales.manage", "purchases.view", "inventory.view"),
        "POST": ("catalog.manage",),
    }
    serializer_class = ProductCategorySerializer
    queryset = ProductCategory.objects.all()
    search_fields = ("code", "name")


class ProductListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("catalog.manage", "sales.view", "sales.manage", "purchases.view", "inventory.view"),
        "POST": ("catalog.manage",),
    }
    serializer_class = ProductSerializer
    queryset = Product.objects.select_related("category", "inventory_item")
    filterset_fields = ("product_type", "category", "is_active", "track_stock")
    search_fields = ("code", "name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class ProductDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("catalog.manage", "sales.view", "sales.manage", "purchases.view", "inventory.view"),
        "PUT": ("catalog.manage",),
        "PATCH": ("catalog.manage",),
    }
    serializer_class = ProductSerializer
    queryset = Product.objects.all()
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx
