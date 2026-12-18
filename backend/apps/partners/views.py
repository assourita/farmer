from decimal import Decimal

from django.db.models import DecimalField, F, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from apps.common.api import FarmQuerysetMixin, assert_same_farm
from apps.invoicing.models import Invoice
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import user_has_any_permission

from .models import BusinessPartner, PartnerContact
from .serializers import BusinessPartnerSerializer, PartnerContactSerializer


class PartnerVisibilityMixin(FarmQuerysetMixin):
    """Sans droit « partenaires », un acheteur ne voit que les fournisseurs."""

    partner_type_field = "partner_type"

    def get_queryset(self):
        qs = super().get_queryset()
        if user_has_any_permission(
            user=self.request.user,
            farm=self.get_farm(),
            codes=("partners.view", "partners.manage"),
        ):
            return qs
        return qs.filter(
            **{
                f"{self.partner_type_field}__in": (
                    BusinessPartner.PartnerType.SUPPLIER,
                    BusinessPartner.PartnerType.CLIENT_SUPPLIER,
                )
            }
        )


def _open_balance(invoice_type):
    """Reste dû du partenaire, hors factures annulées (cf. partner_balance)."""
    total = (
        Invoice.objects.filter(partner=OuterRef("pk"), invoice_type=invoice_type)
        .exclude(status=Invoice.Status.CANCELLED)
        .order_by()
        .values("partner")
        .annotate(due=Sum(F("total_xof") - F("amount_paid_xof")))
        .values("due")
    )
    money = DecimalField(max_digits=16, decimal_places=0)
    return Coalesce(
        Subquery(total, output_field=money), Value(Decimal("0")), output_field=money
    )


class PartnerListCreateView(PartnerVisibilityMixin, generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("partners.view", "partners.manage", "purchases.view"),
        "POST": ("partners.manage",),
    }
    serializer_class = BusinessPartnerSerializer
    queryset = BusinessPartner.objects.all()
    filterset_fields = ("partner_type", "is_active")
    search_fields = ("name", "phone", "city")

    def get_queryset(self):
        qs = super().get_queryset()
        if not user_has_any_permission(
            user=self.request.user,
            farm=self.get_farm(),
            codes=("invoices.view", "payments.view", "finance.view"),
        ):
            return qs
        return qs.annotate(
            receivable_xof=_open_balance(Invoice.InvoiceType.CUSTOMER),
            payable_xof=_open_balance(Invoice.InvoiceType.SUPPLIER),
        )


class PartnerDetailView(PartnerVisibilityMixin, generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("partners.view", "partners.manage", "purchases.view"),
        "PUT": ("partners.manage",),
        "PATCH": ("partners.manage",),
    }
    serializer_class = BusinessPartnerSerializer
    queryset = BusinessPartner.objects.all()
    lookup_field = "id"


class PartnerContactListCreateView(PartnerVisibilityMixin, generics.ListCreateAPIView):
    partner_type_field = "partner__partner_type"
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("partners.view", "partners.manage", "purchases.view"),
        "POST": ("partners.manage",),
    }
    serializer_class = PartnerContactSerializer
    queryset = PartnerContact.objects.select_related("partner")
    filterset_fields = ("partner",)

    def perform_create(self, serializer):
        farm = self.get_farm()
        partner = serializer.validated_data["partner"]
        assert_same_farm(partner, farm=farm)
        serializer.save(farm=farm)
