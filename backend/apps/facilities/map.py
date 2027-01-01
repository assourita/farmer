"""Carte de la ferme : zones → bâtiments → enclos, avec l'état de chaque lot.

Un lot est placé dans son bâtiment ; à défaut, par son dernier lieu de collecte
d'œufs ou son libellé d'enclos (« enclosure_label ») rapproché du code ou du nom d'un
enclos / bâtiment. L'état est calculé ainsi :
- rouge : animaux malades, plan d'élevage en retard ou mortalité > 2 % sur 7 j ;
- orange : occupation au-delà de la capacité, ou action prévue aujourd'hui ;
- vert : rien à signaler.
"""

from __future__ import annotations

from datetime import date, timedelta

from django.db.models import Sum
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.batches.models import AnimalBatch, BatchEvent
from apps.common.api import get_request_farm
from apps.eggs.models import EggCollection
from apps.permissions.rbac import HasFarmPermission

from .models import Building, Enclosure

RED, AMBER, GREEN = "RED", "AMBER", "GREEN"
_RANK = {GREEN: 0, AMBER: 1, RED: 2}


def _norm(value: str) -> str:
    return "".join(ch for ch in (value or "").lower() if ch.isalnum())


def _batch_state(batch: AnimalBatch, today: date) -> tuple[str, list[str]]:
    notes: list[str] = []
    state = GREEN
    week_deaths = -(
        BatchEvent.objects.filter(
            batch=batch, event_type="DEATH", event_date__gte=today - timedelta(days=7)
        ).aggregate(s=Sum("quantity"))["s"]
        or 0
    )
    week_deaths = abs(week_deaths)
    if batch.current_count and week_deaths / max(batch.current_count, 1) > 0.02:
        state = RED
        notes.append(f"{week_deaths} morts en 7 jours")
    planned = getattr(batch, "planned_actions", None)
    if planned is not None:
        late = planned.filter(status="PENDING", due_date__lt=today).count()
        due = planned.filter(status="PENDING", due_date=today).count()
        if late:
            state = RED
            notes.append(f"{late} action(s) du plan en retard")
        elif due and state == GREEN:
            state = AMBER
            notes.append(f"{due} action(s) prévue(s) aujourd’hui")
    return state, notes


class FarmMapView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("dashboard.view", "batches.view", "animals.view")

    def get(self, request):
        farm = get_request_farm(request)
        today = date.today()
        buildings = list(
            Building.objects.filter(farm=farm, is_active=True).select_related("zone", "poultry_type").order_by("zone__name", "code")
        )
        enclosures = list(Enclosure.objects.filter(farm=farm, is_active=True).order_by("code"))
        batches = list(
            AnimalBatch.objects.filter(farm=farm, status=AnimalBatch.Status.ACTIVE).select_related("species")
        )

        # Dernier bâtiment de collecte par lot de pondeuses.
        last_building: dict[str, str] = {}
        for row in (
            EggCollection.objects.filter(farm=farm, building__isnull=False, batch__in=batches)
            .order_by("batch_id", "-collected_at")
            .values("batch_id", "building_id")
        ):
            last_building.setdefault(str(row["batch_id"]), str(row["building_id"]))

        by_key_enclosure = {}
        for e in enclosures:
            by_key_enclosure[_norm(e.code)] = e
            by_key_enclosure[_norm(e.name)] = e
        by_key_building = {}
        for b in buildings:
            by_key_building[_norm(b.code)] = b
            by_key_building[_norm(b.name)] = b

        building_ids = {b.id for b in buildings}
        placed: dict[str, list[dict]] = {}
        unplaced: list[dict] = []
        for batch in batches:
            state, notes = _batch_state(batch, today)
            item = {
                "id": str(batch.id),
                "code": batch.code,
                "name": batch.name,
                "species": batch.species.name if batch.species_id else "",
                "count": batch.current_count,
                "state": state,
                "notes": notes,
            }
            key = _norm(batch.enclosure_label)
            target = None
            if batch.building_id in building_ids:
                target = f"b:{batch.building_id}"
            elif key and key in by_key_enclosure:
                target = f"e:{by_key_enclosure[key].id}"
            elif key and key in by_key_building:
                target = f"b:{by_key_building[key].id}"
            elif str(batch.id) in last_building:
                target = f"b:{last_building[str(batch.id)]}"
            if target:
                placed.setdefault(target, []).append(item)
            else:
                unplaced.append(item)

        def worst(items: list[dict]) -> str:
            return max((i["state"] for i in items), key=lambda s: _RANK[s], default=GREEN)

        zones: dict[str, dict] = {}
        for b in buildings:
            encl = []
            for e in (x for x in enclosures if x.building_id == b.id):
                items = placed.get(f"e:{e.id}", [])
                over = bool(e.capacity and e.current_occupancy > e.capacity)
                state = worst(items)
                if over and state == GREEN:
                    state = AMBER
                encl.append(
                    {
                        "id": str(e.id),
                        "code": e.code,
                        "name": e.name,
                        "type": e.get_enclosure_type_display(),
                        "capacity": e.capacity,
                        "occupancy": e.current_occupancy,
                        "condition": e.get_condition_display(),
                        "state": state,
                        "batches": items,
                    }
                )
            items = placed.get(f"b:{b.id}", [])
            heads = sum(i["count"] or 0 for i in items) + sum(e["occupancy"] for e in encl)
            state = max([worst(items)] + [e["state"] for e in encl], key=lambda s: _RANK[s])
            if b.capacity and heads > b.capacity and state == GREEN:
                state = AMBER
            if b.condition in ("POOR", "UNDER_REPAIR") and state == GREEN:
                state = AMBER
            zone_key = str(b.zone_id) if b.zone_id else "none"
            zone = zones.setdefault(
                zone_key,
                {"id": zone_key, "name": b.zone.name if b.zone_id else "Sans zone", "buildings": []},
            )
            zone["buildings"].append(
                {
                    "id": str(b.id),
                    "code": b.code,
                    "name": b.name,
                    "type": b.building_type,
                    "type_label": (
                        b.poultry_type.name
                        if b.poultry_type_id
                        else b.get_building_type_display()
                    ),
                    "capacity": b.capacity,
                    "heads": heads,
                    "condition": b.get_condition_display(),
                    "state": state,
                    "batches": items,
                    "enclosures": encl,
                }
            )
        all_states = [b["state"] for z in zones.values() for b in z["buildings"]] + [u["state"] for u in unplaced]
        return Response(
            {
                "zones": list(zones.values()),
                "unplaced": unplaced,
                "counts": {s: all_states.count(s) for s in (RED, AMBER, GREEN)},
            }
        )
