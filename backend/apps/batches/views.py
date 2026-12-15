from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import log_action
from apps.common.api import FarmQuerysetMixin, get_request_farm

from .models import AnimalBatch, BatchEvent
from .serializers import AnimalBatchSerializer, BatchEventSerializer
from .services import apply_batch_event, close_batch


class BatchListCreateView(FarmQuerysetMixin, generics.ListCreateAPIView):
    serializer_class = AnimalBatchSerializer
    queryset = AnimalBatch.objects.select_related("species", "breed")
    filterset_fields = ("species", "status")
    search_fields = ("code", "name")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx

    def perform_create(self, serializer):
        farm = self.get_farm()
        initial = serializer.validated_data.get("initial_count", 0)
        batch = serializer.save(farm=farm, current_count=initial)
        log_action(
            user=self.request.user,
            farm=farm,
            action="CREATE",
            entity_type="AnimalBatch",
            entity_id=str(batch.id),
            new_value={"code": batch.code, "initial_count": batch.initial_count},
        )


class BatchDetailView(FarmQuerysetMixin, generics.RetrieveUpdateAPIView):
    serializer_class = AnimalBatchSerializer
    queryset = AnimalBatch.objects.select_related("species", "breed")
    lookup_field = "id"

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["farm"] = self.get_farm()
        return ctx


class BatchCloseView(APIView):
    def post(self, request, id):
        farm = get_request_farm(request)
        try:
            batch = AnimalBatch.objects.get(id=id, farm=farm)
            batch = close_batch(
                batch=batch,
                user=request.user,
                reason=request.data.get("reason", ""),
            )
        except AnimalBatch.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        log_action(
            user=request.user,
            farm=farm,
            action="CLOSE",
            entity_type="AnimalBatch",
            entity_id=str(batch.id),
        )
        return Response(AnimalBatchSerializer(batch, context={"farm": farm}).data)


class BatchEventCreateView(APIView):
    def post(self, request):
        farm = get_request_farm(request)
        serializer = BatchEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = serializer.validated_data["batch"]
        try:
            event = apply_batch_event(
                farm=farm,
                batch=batch,
                event_type=serializer.validated_data["event_type"],
                quantity=serializer.validated_data["quantity"],
                event_date=serializer.validated_data["event_date"],
                reason=serializer.validated_data.get("reason", ""),
                notes=serializer.validated_data.get("notes", ""),
                user=request.user,
            )
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        log_action(
            user=request.user,
            farm=farm,
            action="BATCH_EVENT",
            entity_type="BatchEvent",
            entity_id=str(event.id),
            new_value={
                "type": event.event_type,
                "quantity": event.quantity,
                "current_count": event.batch.current_count,
            },
        )
        return Response(BatchEventSerializer(event).data, status=status.HTTP_201_CREATED)


class BatchEventListView(FarmQuerysetMixin, generics.ListAPIView):
    serializer_class = BatchEventSerializer
    queryset = BatchEvent.objects.select_related("batch")
    filterset_fields = ("batch", "event_type")
