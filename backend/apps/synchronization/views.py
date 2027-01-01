from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.batches.models import AnimalBatch
from apps.batches.views import BATCH_READ_PERMISSIONS
from apps.common.api import get_request_farm
from apps.eggs.services import eggs_per_tray_for_farm
from apps.farms.serializers import FarmSettingsSerializer
from apps.farms.regional import get_farm_settings
from apps.facilities.models import Building
from apps.inventory.models import InventoryItem
from apps.livestock.models import Animal
from apps.permissions.rbac import HasFarmPermission
from apps.permissions.services import get_user_permission_codes, user_has_permission
from apps.purchasing.models import PurchaseRequest
from apps.tasks.models import Task

from .models import SyncOperation
from .serializers import SyncOperationSerializer, SyncPushSerializer
from .services import SyncRejected, apply_sync_operation, parse_client_datetime


class SyncPushView(APIView):
    """Receive offline outbox operations. Idempotent per client_operation_id."""

    def post(self, request):
        farm = get_request_farm(request)
        if farm.status == farm.Status.SUSPENDED:
            # Les saisies restent dans le téléphone jusqu'au renouvellement.
            raise PermissionDenied(HasFarmPermission.suspended_message)
        serializer = SyncPushSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        results = []
        for item in serializer.validated_data["operations"]:
            try:
                op = apply_sync_operation(
                    farm=farm,
                    user=request.user,
                    client_operation_id=item["client_operation_id"],
                    operation_type=item["operation_type"],
                    payload=item.get("payload") or {},
                    client_created_at=parse_client_datetime(
                        item.get("client_created_at")
                    ),
                )
                results.append(
                    {
                        "client_operation_id": str(item["client_operation_id"]),
                        "status": op.status,
                        "server_id": str(op.id),
                        "result": op.result,
                        "error_message": op.error_message,
                    }
                )
            except SyncRejected as exc:
                op = SyncOperation.objects.filter(
                    farm=farm, client_operation_id=item["client_operation_id"]
                ).first()
                results.append(
                    {
                        "client_operation_id": str(item["client_operation_id"]),
                        "status": op.status if op else exc.status,
                        "server_id": str(op.id) if op else None,
                        "result": op.result if op else {},
                        "error_message": str(exc),
                    }
                )

        return Response({"results": results}, status=status.HTTP_200_OK)


# Section du pull → permissions de lecture (une suffit). Section vide sinon.
PULL_SECTION_PERMISSIONS = {
    "animals": ("animals.view",),
    "tasks": ("tasks.view", "tasks.manage", "tasks.self", "team.manage"),
    "batches": BATCH_READ_PERMISSIONS,
    "inventory_items": ("inventory.view",),
    # Aliments seuls : nécessaires pour saisir une consommation.
    "feed_items": ("inventory.view", "inventory.issue", "eggs.record", "batches.manage"),
    "buildings": ("eggs.view", "eggs.record", "batches.view"),
    "purchase_requests": ("purchases.view", "purchases.request", "purchases.approve"),
}


class SyncPullView(APIView):
    """Pull essential field data for offline cache."""

    def get(self, request):
        farm = get_request_farm(request)
        codes = get_user_permission_codes(user=request.user, farm=farm)

        def visible(section, queryset):
            if codes.intersection(PULL_SECTION_PERMISSIONS[section]):
                return queryset
            return queryset.none()

        animals = list(
            visible("animals", Animal.objects.filter(farm=farm, is_archived=False))
            .order_by("-updated_at")[:500]
            .values(
                "id",
                "internal_id",
                "tag_number",
                "name",
                "status",
                "sex",
                "species__code",
                "observations",
                "updated_at",
            )
        )
        tasks = list(
            visible("tasks", Task.objects.filter(farm=farm))
            .exclude(status=Task.Status.CANCELLED)
            .order_by("-updated_at")[:300]
            .values(
                "id",
                "title",
                "description",
                "status",
                "priority",
                "due_at",
                "updated_at",
            )
        )
        batches = list(
            visible(
                "batches",
                AnimalBatch.objects.filter(
                    farm=farm, status=AnimalBatch.Status.ACTIVE
                ),
            )
            .select_related("species")
            .order_by("-updated_at")[:300]
            .values(
                "id",
                "code",
                "name",
                "species__code",
                "current_count",
                "building_id",
                "building__name",
                "building__poultry_type__name",
                "building__poultry_type__lays_eggs",
                "status",
                "updated_at",
            )
        )
        active_items = InventoryItem.objects.filter(farm=farm, is_active=True)
        inventory_items = list(
            visible("inventory_items", active_items)
            .order_by("code")[:400]
            .values(
                "id",
                "code",
                "name",
                "category",
                "unit",
                "quantity_on_hand",
                "alert_threshold",
                "location",
            )
        )
        feed_items = list(
            visible(
                "feed_items",
                active_items.filter(category=InventoryItem.Category.FEED),
            )
            .order_by("code")[:200]
            .values("id", "code", "name", "unit", "quantity_on_hand")
        )
        buildings = list(
            visible(
                "buildings",
                Building.objects.filter(
                    farm=farm,
                    building_type=Building.BuildingType.POULTRY_HOUSE,
                    is_active=True,
                ),
            )
            .order_by("code")[:100]
            .values("id", "code", "name", "building_type")
        )
        purchase_requests = list(
            visible(
                "purchase_requests",
                PurchaseRequest.objects.filter(
                    farm=farm,
                    status__in=[
                        PurchaseRequest.Status.DRAFT,
                        PurchaseRequest.Status.PENDING_APPROVAL,
                    ],
                ),
            )
            .select_related("requested_by")
            .prefetch_related("items")
            .order_by("-created_at")[:100]
        )

        for row in animals:
            row["id"] = str(row["id"])
            row["species_code"] = row.pop("species__code", "") or ""
            row["updated_at"] = (
                row["updated_at"].isoformat() if row["updated_at"] else None
            )
        for row in tasks:
            row["id"] = str(row["id"])
            row["due_at"] = row["due_at"].isoformat() if row["due_at"] else None
            row["updated_at"] = (
                row["updated_at"].isoformat() if row["updated_at"] else None
            )
        for row in batches:
            row["id"] = str(row["id"])
            row["building"] = str(row.pop("building_id") or "")
            row["building_name"] = row.pop("building__name", "") or ""
            row["poultry_type"] = row.pop("building__poultry_type__name", "") or ""
            row["lays_eggs"] = (
                row.pop("building__poultry_type__lays_eggs", None) is not False
            )
            row["species_code"] = row.pop("species__code", "") or ""
            row["updated_at"] = (
                row["updated_at"].isoformat() if row["updated_at"] else None
            )
        for row in inventory_items:
            row["id"] = str(row["id"])
            row["quantity_on_hand"] = str(row["quantity_on_hand"])
            row["alert_threshold"] = str(row["alert_threshold"])
        for row in feed_items:
            row["id"] = str(row["id"])
            row["quantity_on_hand"] = str(row["quantity_on_hand"])
        for row in buildings:
            row["id"] = str(row["id"])

        purchase_payload = []
        for pr in purchase_requests:
            first = pr.items.first()
            purchase_payload.append(
                {
                    "id": str(pr.id),
                    "number": pr.number,
                    "category": pr.category,
                    "status": pr.status,
                    "notes": pr.notes or "",
                    "total_estimated_xof": str(pr.total_estimated_xof),
                    "requested_by": (
                        pr.requested_by.username if pr.requested_by_id else ""
                    ),
                    "summary": (first.description if first else pr.notes) or pr.number,
                    "created_at": pr.created_at.isoformat() if pr.created_at else None,
                    "updated_at": pr.updated_at.isoformat() if pr.updated_at else None,
                }
            )

        return Response(
            {
                "farm_id": str(farm.id),
                "animals": animals,
                "tasks": tasks,
                "batches": batches,
                "inventory_items": inventory_items,
                "feed_items": feed_items,
                "buildings": buildings,
                "purchase_requests": purchase_payload,
                "settings": {
                    **FarmSettingsSerializer(get_farm_settings(farm)).data,
                    "eggs_per_tray": eggs_per_tray_for_farm(farm),
                },
            }
        )


class SyncOperationsListView(APIView):
    """Ses propres opérations ; toutes celles de la ferme avec audit.view."""

    def get(self, request):
        farm = get_request_farm(request)
        qs = SyncOperation.objects.filter(farm=farm)
        if not user_has_permission(user=request.user, farm=farm, code="audit.view"):
            qs = qs.filter(user=request.user)
        qs = qs.order_by("-created_at")[:100]
        return Response(SyncOperationSerializer(qs, many=True).data)
