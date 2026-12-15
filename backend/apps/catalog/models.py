from decimal import Decimal

from django.db import models

from apps.common.models import TimeStampedModel, UUIDModel


class ProductCategory(UUIDModel, TimeStampedModel):
    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="product_categories"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "product categories"
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_product_category_per_farm"
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Product(UUIDModel, TimeStampedModel):
    class ProductType(models.TextChoices):
        ANIMAL = "ANIMAL", "Animaux"
        ANIMAL_BATCH = "ANIMAL_BATCH", "Lots d'animaux"
        MEAT = "MEAT", "Viande"
        MILK = "MILK", "Lait"
        EGGS = "EGGS", "Œufs"
        MANURE = "MANURE", "Fumier"
        FEED = "FEED", "Aliments"
        MEDICINE = "MEDICINE", "Médicaments"
        MATERIAL = "MATERIAL", "Matériel"
        SERVICE = "SERVICE", "Services"
        TRANSPORT = "TRANSPORT", "Transport"
        OTHER = "OTHER", "Autres"

    farm = models.ForeignKey(
        "farms.Farm", on_delete=models.PROTECT, related_name="products"
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=200)
    product_type = models.CharField(
        max_length=30, choices=ProductType.choices, default=ProductType.OTHER
    )
    category = models.ForeignKey(
        ProductCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="products",
    )
    description = models.TextField(blank=True)
    unit = models.CharField(max_length=30, default="unité")
    purchase_price_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )
    sale_price_xof = models.DecimalField(
        max_digits=14, decimal_places=0, default=Decimal("0")
    )
    track_stock = models.BooleanField(default=False)
    inventory_item = models.ForeignKey(
        "inventory.InventoryItem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="catalog_products",
    )
    species = models.ForeignKey(
        "species.Species",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="products",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["farm", "code"], name="uniq_product_code_per_farm"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"
