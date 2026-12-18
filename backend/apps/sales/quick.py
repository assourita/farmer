"""Vente rapide : commande, livraison et facture client en une seule opération."""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from apps.batches.models import AnimalBatch
from apps.catalog.models import Product
from apps.common.api import assert_same_farm
from apps.common.documents import next_document_number
from apps.deliveries.services import deliver_remaining_from_order
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner as Partner

from .models import SalesOrder, SalesOrderItem
from .services import create_customer_invoice_from_order


class QuickSaleLineSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(), required=False, allow_null=True
    )
    batch = serializers.PrimaryKeyRelatedField(
        queryset=AnimalBatch.objects.all(), required=False, allow_null=True
    )
    animal = serializers.PrimaryKeyRelatedField(
        queryset=Animal.objects.all(), required=False, allow_null=True
    )
    description = serializers.CharField(required=False, allow_blank=True, max_length=255)
    quantity = serializers.DecimalField(
        max_digits=14, decimal_places=3, min_value=Decimal("0.001")
    )
    unit_price_xof = serializers.DecimalField(
        max_digits=14, decimal_places=0, min_value=Decimal("0")
    )
    unit = serializers.CharField(required=False, allow_blank=True, max_length=30)

    def validate(self, attrs):
        if not (attrs.get("product") or attrs.get("batch") or attrs.get("animal")):
            if not attrs.get("description"):
                raise serializers.ValidationError(
                    "Choisissez un produit, un lot ou un animal, ou décrivez la ligne."
                )
        animal = attrs.get("animal")
        if animal and attrs["quantity"] != 1:
            raise serializers.ValidationError("Un animal se vend à l'unité (quantité 1).")
        return attrs


class QuickSaleSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(queryset=Partner.objects.all())
    lines = QuickSaleLineSerializer(many=True, allow_empty=False)
    due_days = serializers.IntegerField(min_value=0, max_value=180, default=0)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=500)

    def validate_customer(self, customer):
        if customer.partner_type not in (
            Partner.PartnerType.CLIENT,
            Partner.PartnerType.CLIENT_SUPPLIER,
        ):
            raise serializers.ValidationError("Ce partenaire n'est pas un client.")
        return customer


def _line_label(line) -> tuple[str, str]:
    product, batch, animal = line.get("product"), line.get("batch"), line.get("animal")
    unit = line.get("unit") or ""
    if line.get("description"):
        label = line["description"]
    elif product:
        label = product.name
    elif batch:
        label = f"Lot {batch.code} · {batch.name}"
    else:
        label = f"Animal {animal.internal_id}"
    if not unit:
        unit = product.unit if product else ("tête" if (batch or animal) else "unité")
    return label, unit


@transaction.atomic
def quick_sale(*, farm, user, customer, lines, due_days=0, notes=""):
    """Crée la commande, la livre en entier (stock, animaux, lots) et la facture.

    Tout est annulé si une étape échoue (stock insuffisant, animal déjà vendu…).
    L'encaissement reste à faire par une personne qui en a le droit.
    """
    assert_same_farm(customer, farm=farm)
    order = SalesOrder.objects.create(
        farm=farm,
        number=next_document_number(SalesOrder, farm, "CV"),
        created_by=user,
        status=SalesOrder.Status.CONFIRMED,
        customer=customer,
        ordered_at=timezone.localdate(),
        notes=notes or "Vente rapide",
    )
    total = Decimal("0")
    for line in lines:
        product, batch, animal = line.get("product"), line.get("batch"), line.get("animal")
        assert_same_farm(product, batch, animal, farm=farm)
        if animal and animal.status in (Animal.Status.SOLD, Animal.Status.DEAD):
            raise ValueError(f"L'animal {animal.internal_id} n'est plus disponible.")
        if batch and line["quantity"] > batch.current_count:
            raise ValueError(
                f"Le lot {batch.code} n'a que {batch.current_count} tête(s)."
            )
        label, unit = _line_label(line)
        qty = Decimal(line["quantity"])
        price = Decimal(line["unit_price_xof"])
        line_total = (qty * price).quantize(Decimal("1"))
        SalesOrderItem.objects.create(
            farm=farm,
            order=order,
            product=product,
            batch=batch,
            animal=animal,
            description=label,
            quantity_ordered=qty,
            unit=unit,
            unit_price_xof=price,
            line_total_xof=line_total,
        )
        total += line_total
    order.total_xof = total
    order.save(update_fields=["total_xof", "updated_at"])

    delivery = deliver_remaining_from_order(order=order, user=user, auto_confirm=True)
    invoice = create_customer_invoice_from_order(order=order, user=user)
    if due_days:
        invoice.due_at = invoice.issued_at + timedelta(days=due_days)
        invoice.save(update_fields=["due_at", "updated_at"])
    order.refresh_from_db()
    return order, delivery, invoice


def sales_catalog(*, farm) -> dict:
    """Produits vendables avec le stock réellement disponible, et lots vendables."""
    products = []
    for p in (
        Product.objects.filter(farm=farm, is_active=True)
        .select_related("inventory_item", "species")
        .order_by("name")
    ):
        available = None
        if p.track_stock and p.inventory_item_id:
            available = str(p.inventory_item.quantity_on_hand)
        products.append(
            {
                "id": str(p.id),
                "code": p.code,
                "name": p.name,
                "product_type": p.product_type,
                "unit": p.unit,
                "sale_price_xof": str(p.sale_price_xof),
                "available": available,
                "species_name": p.species.name if p.species_id else "",
            }
        )
    batches = [
        {
            "id": str(b.id),
            "code": b.code,
            "name": b.name,
            "species_name": b.species.name if b.species_id else "",
            "current_count": b.current_count,
        }
        for b in AnimalBatch.objects.filter(
            farm=farm, current_count__gt=0, status=AnimalBatch.Status.ACTIVE
        )
        .select_related("species")
        .order_by("code")
    ]
    return {"products": products, "batches": batches}
