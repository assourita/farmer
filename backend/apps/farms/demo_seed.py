"""
Jeu de données démo pour tests manuels et scénarios automatisés.

Usage:
  python manage.py seed_demo_platform
  # ou: from apps.farms.demo_seed import seed_demo_platform
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from apps.batches.models import AnimalBatch
from apps.catalog.models import Product
from apps.employees.models import AttendanceRecord, Employee
from apps.eggs.models import EggCollection
from apps.farms.models import Farm, FarmMembership, FarmSettings
from apps.health.models import HealthRecord
from apps.inventory.models import InventoryItem
from apps.inventory.services import apply_stock_movement
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.permissions.models import Role
from apps.permissions.services import provision_farm_roles, set_membership_roles
from apps.species.models import Species
from apps.species.services import ensure_default_species_and_breeds
from apps.tasks.models import Task
from apps.treasury.models import CashAccount

User = get_user_model()

DEMO_PASSWORD = "Ferme2026!"
DEMO_FARM_SLUG = "ferme-demo"
DEMO_PLATFORM_ADMIN = "platform.admin"

DEMO_USERS = (
    ("prop.ferme", "Aïssata", "Diallo", Role.SystemCode.OWNER),
    ("admin.ferme", "Moussa", "Konaté", Role.SystemCode.ADMIN),
    ("gerant.ferme", "Ibrahim", "Traoré", Role.SystemCode.FARM_MANAGER),
    ("elevage.ferme", "Fatoumata", "Keita", Role.SystemCode.LIVESTOCK_MANAGER),
    ("vet.ferme", "Amadou", "Sangaré", Role.SystemCode.VET),
    ("magasin.ferme", "Oumar", "Cissé", Role.SystemCode.STOREKEEPER),
    ("compta.ferme", "Mariama", "Coulibaly", Role.SystemCode.ACCOUNTANT),
    ("commercial.ferme", "Sekou", "Touré", Role.SystemCode.SALES),
    ("ouvrier.ferme", "Boubacar", "Dembélé", Role.SystemCode.EMPLOYEE),
)

JOB_BY_ROLE = {
    Role.SystemCode.FARM_MANAGER: "Gérant",
    Role.SystemCode.LIVESTOCK_MANAGER: "Responsable d'élevage",
    Role.SystemCode.VET: "Vétérinaire",
    Role.SystemCode.STOREKEEPER: "Magasinier",
    Role.SystemCode.ACCOUNTANT: "Comptable",
    Role.SystemCode.SALES: "Commercial",
    Role.SystemCode.EMPLOYEE: "Ouvrier",
}


def _user(username, first, last, *, platform_admin=False):
    user, _ = User.objects.get_or_create(
        username=username,
        defaults={
            "first_name": first,
            "last_name": last,
            "email": f"{username}@ferme.local",
        },
    )
    user.first_name = first
    user.last_name = last
    user.email = f"{username}@ferme.local"
    user.is_active = True
    if platform_admin:
        user.is_platform_admin = True
        user.is_staff = True
    user.set_password(DEMO_PASSWORD)
    user.save()
    return user


@transaction.atomic
def seed_demo_platform(
    *, reset: bool = False, with_platform_admin: bool = True
) -> dict:
    """Crée / enrichit la ferme démo + comptes par rôle. Idempotent."""
    ensure_default_species_and_breeds()
    poultry = Species.objects.get(code=Species.Code.POULTRY)
    cattle = Species.objects.get(code=Species.Code.CATTLE)

    if reset:
        Farm.objects.filter(slug=DEMO_FARM_SLUG).delete()

    farm, created_farm = Farm.objects.get_or_create(
        slug=DEMO_FARM_SLUG,
        defaults={
            "name": "Ferme Démo Diallo",
            "city": "Bamako",
            "country": "ML",
        },
    )
    farm.name = "Ferme Démo Diallo"
    farm.city = "Bamako"
    farm.country = "ML"
    farm.is_active = True
    farm.save()
    FarmSettings.objects.get_or_create(farm=farm)

    roles = provision_farm_roles(farm)
    users = {}
    employees = {}

    for username, first, last, code in DEMO_USERS:
        user = _user(username, first, last)
        users[code] = user
        membership, _ = FarmMembership.objects.update_or_create(
            farm=farm,
            user=user,
            defaults={"role": roles[code], "is_active": True, "is_default": True},
        )
        set_membership_roles(membership=membership, role_objs=[roles[code]])
        FarmMembership.objects.filter(user=user).exclude(pk=membership.pk).update(
            is_default=False
        )
        job = JOB_BY_ROLE.get(code)
        if job:
            emp, _ = Employee.objects.update_or_create(
                farm=farm,
                user=user,
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "job_title": job,
                    "status": Employee.Status.ACTIVE,
                    "hire_date": date.today() - timedelta(days=120),
                    "remuneration_xof": Decimal("150000"),
                },
            )
            emp.roles.set([roles[code]])
            emp.role = roles[code]
            emp.save(update_fields=["role", "updated_at"])
            employees[code] = emp

    extra, _ = Employee.objects.update_or_create(
        farm=farm,
        first_name="Awa",
        last_name="Diarra",
        defaults={
            "job_title": "Ouvrière",
            "status": Employee.Status.ACTIVE,
            "hire_date": date.today() - timedelta(days=40),
            "reports_to": employees.get(Role.SystemCode.LIVESTOCK_MANAGER),
            "remuneration_xof": Decimal("90000"),
        },
    )
    if hasattr(extra, "roles"):
        extra.roles.set([roles[Role.SystemCode.EMPLOYEE]])

    # Jamais en production : ce compte administre toutes les fermes.
    platform = None
    if with_platform_admin:
        platform = _user(
            DEMO_PLATFORM_ADMIN, "Plateforme", "Admin", platform_admin=True
        )

    batch, _ = AnimalBatch.objects.update_or_create(
        farm=farm,
        code="LOT-PONTE-01",
        defaults={
            "name": "Ponte bâtiment A",
            "species": poultry,
            "formed_at": date.today() - timedelta(days=90),
            "initial_count": 500,
            "current_count": 482,
            "status": AnimalBatch.Status.ACTIVE,
            "enclosure_label": "Bâtiment A",
            "responsible": users[Role.SystemCode.LIVESTOCK_MANAGER],
        },
    )
    # Plan de la ferme (carte) : une zone volailles, une zone ruminants.
    from apps.facilities.models import Building, Enclosure, FacilityZone

    zone_v, _ = FacilityZone.objects.update_or_create(
        farm=farm, code="Z-VOL", defaults={"name": "Zone volailles"}
    )
    zone_r, _ = FacilityZone.objects.update_or_create(
        farm=farm, code="Z-RUM", defaults={"name": "Zone ruminants"}
    )
    Building.objects.update_or_create(
        farm=farm, code="BAT-A",
        defaults={"name": "Bâtiment A", "zone": zone_v, "capacity": 600,
                  "building_type": Building.BuildingType.POULTRY_HOUSE},
    )
    Building.objects.update_or_create(
        farm=farm, code="BAT-B",
        defaults={"name": "Bâtiment B", "zone": zone_v, "capacity": 600,
                  "building_type": Building.BuildingType.POULTRY_HOUSE,
                  "condition": Building.Condition.UNDER_REPAIR},
    )
    bergerie, _ = Building.objects.update_or_create(
        farm=farm, code="BERG",
        defaults={"name": "Bergerie", "zone": zone_r, "capacity": 40,
                  "building_type": Building.BuildingType.BARN},
    )
    Enclosure.objects.update_or_create(
        farm=farm, code="ENC-1",
        defaults={"name": "Enclos bovins", "building": bergerie, "capacity": 10, "current_occupancy": 1},
    )
    Building.objects.update_or_create(
        farm=farm, code="QUAR",
        defaults={"name": "Quarantaine", "zone": zone_r, "capacity": 5,
                  "building_type": Building.BuildingType.QUARANTINE},
    )

    animal_ok, _ = Animal.objects.update_or_create(
        farm=farm,
        internal_id="VOL-001",
        defaults={
            "tag_number": "ML-V-001",
            "name": "Poule 1",
            "species": poultry,
            "sex": Animal.Sex.FEMALE,
            "status": Animal.Status.ACTIVE,
            "batch": batch,
        },
    )
    animal_sick, _ = Animal.objects.update_or_create(
        farm=farm,
        internal_id="VOL-002",
        defaults={
            "tag_number": "ML-V-002",
            "name": "Poule malade",
            "species": poultry,
            "sex": Animal.Sex.FEMALE,
            "status": Animal.Status.SICK,
            "batch": batch,
        },
    )
    Animal.objects.update_or_create(
        farm=farm,
        internal_id="BOV-001",
        defaults={
            "tag_number": "ML-B-001",
            "name": "Vache 1",
            "species": cattle,
            "sex": Animal.Sex.FEMALE,
            "status": Animal.Status.ACTIVE,
        },
    )

    HealthRecord.objects.update_or_create(
        farm=farm,
        animal=animal_sick,
        record_type=HealthRecord.RecordType.OBSERVATION,
        recorded_at=date.today(),
        defaults={
            "diagnosis": "Baisse d’appétit",
            "symptoms": "Signalement terrain",
            "observations": "À surveiller",
            "validation_status": HealthRecord.ValidationStatus.VALIDATED,
            "reported_by": users[Role.SystemCode.EMPLOYEE],
            "responsible": users[Role.SystemCode.VET],
        },
    )

    EggCollection.objects.update_or_create(
        farm=farm,
        batch=batch,
        collected_at=date.today(),
        defaults={
            "quantity": 420,
            "broken": 8,
            "unit_mode": EggCollection.UnitMode.EGG,
            "created_by": users[Role.SystemCode.EMPLOYEE],
        },
    )

    feed, _ = InventoryItem.objects.update_or_create(
        farm=farm,
        code="ALIM-MAIS",
        defaults={
            "name": "Maïs grain",
            "category": InventoryItem.Category.FEED,
            "unit": "kg",
            "alert_threshold": Decimal("100"),
            "location": "Magasin central",
            "is_active": True,
        },
    )
    if feed.quantity_on_hand < Decimal("80"):
        apply_stock_movement(
            farm=farm,
            item=feed,
            movement_type="IN",
            quantity=Decimal("80") - feed.quantity_on_hand,
            user=users[Role.SystemCode.STOREKEEPER],
            reason="Stock initial démo",
        )
        feed.refresh_from_db()

    med, _ = InventoryItem.objects.update_or_create(
        farm=farm,
        code="MED-VIT",
        defaults={
            "name": "Vitamines",
            "category": InventoryItem.Category.MEDICINE,
            "unit": "flacon",
            "quantity_on_hand": Decimal("12"),
            "alert_threshold": Decimal("5"),
            "location": "Pharmacie",
            "is_active": True,
        },
    )

    supplier, _ = BusinessPartner.objects.update_or_create(
        farm=farm,
        name="Fournisseur Sahel Feed",
        defaults={
            "partner_type": BusinessPartner.PartnerType.SUPPLIER,
            "phone": "+22370000001",
            "is_active": True,
        },
    )
    customer, _ = BusinessPartner.objects.update_or_create(
        farm=farm,
        name="Client Marché Central",
        defaults={
            "partner_type": BusinessPartner.PartnerType.CLIENT,
            "phone": "+22370000002",
            "is_active": True,
        },
    )
    Product.objects.update_or_create(
        farm=farm,
        code="ALIM-MAIS",
        defaults={
            "name": "Maïs grain",
            "product_type": Product.ProductType.FEED,
            "unit": "kg",
            "purchase_price_xof": Decimal("200"),
            "sale_price_xof": Decimal("0"),
            "inventory_item": feed,
            "is_active": True,
        },
    )

    cash, _ = CashAccount.objects.update_or_create(
        farm=farm,
        code="CAISSE-01",
        defaults={
            "name": "Caisse principale",
            "account_type": CashAccount.AccountType.CASH,
            "balance_xof": Decimal("500000"),
            "is_active": True,
        },
    )
    CashAccount.objects.update_or_create(
        farm=farm,
        code="OM-01",
        defaults={
            "name": "Orange Money",
            "account_type": CashAccount.AccountType.MOBILE_MONEY,
            "balance_xof": Decimal("150000"),
            "is_active": True,
        },
    )

    Task.objects.update_or_create(
        farm=farm,
        title="Contrôle bâtiment A",
        defaults={
            "description": "Vérifier abreuvoirs et ventilation",
            "priority": Task.Priority.HIGH,
            "status": Task.Status.TODO,
            "due_at": timezone.now() + timedelta(hours=8),
            "assigned_user": users[Role.SystemCode.EMPLOYEE],
            "assigned_employee": employees.get(Role.SystemCode.EMPLOYEE),
            "created_by": users[Role.SystemCode.LIVESTOCK_MANAGER],
            "batch": batch,
        },
    )
    Task.objects.update_or_create(
        farm=farm,
        title="Visite sanitaire VOL-002",
        defaults={
            "description": "Examiner la poule malade",
            "priority": Task.Priority.URGENT,
            "status": Task.Status.TODO,
            "due_at": timezone.now() + timedelta(hours=4),
            "assigned_user": users[Role.SystemCode.VET],
            "created_by": users[Role.SystemCode.FARM_MANAGER],
            "animal": animal_sick,
        },
    )

    today = date.today()
    for emp in Employee.objects.filter(farm=farm, status=Employee.Status.ACTIVE):
        AttendanceRecord.objects.update_or_create(
            farm=farm,
            employee=emp,
            date=today,
            defaults={
                "status": AttendanceRecord.Status.PRESENT,
                "recorded_by": users[Role.SystemCode.FARM_MANAGER],
            },
        )

    return {
        "farm": farm,
        "created_farm": created_farm,
        "roles": roles,
        "users": users,
        "employees": employees,
        "batch": batch,
        "animal_ok": animal_ok,
        "animal_sick": animal_sick,
        "feed": feed,
        "med": med,
        "supplier": supplier,
        "customer": customer,
        "cash": cash,
        "platform_admin": platform,
        "password": DEMO_PASSWORD,
    }
