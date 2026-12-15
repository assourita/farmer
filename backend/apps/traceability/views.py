from django.http import HttpResponse
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.batches.models import AnimalBatch
from apps.common.api import FarmQuerysetMixin, get_request_farm
from apps.livestock.models import Animal
from apps.partners.models import BusinessPartner
from apps.permissions.rbac import HasFarmPermission
from apps.sales.models import SalesOrder

from .models import TraceCertificate
from .pdf import build_trace_certificate_pdf
from .serializers import IssueCertificateSerializer, TraceCertificateSerializer
from .services import build_trace_dossier, issue_certificate, lookup_subjects


class TraceLookupView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "batches.view", "sales.view")

    def get(self, request):
        farm = get_request_farm(request)
        q = request.query_params.get("q", "")
        return Response(lookup_subjects(farm=farm, query=q))


class TraceDossierView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "batches.view", "sales.view")

    def get(self, request):
        farm = get_request_farm(request)
        animal_id = request.query_params.get("animal")
        batch_id = request.query_params.get("batch")
        animal = None
        batch = None
        if animal_id:
            animal = Animal.objects.filter(id=animal_id, farm=farm).first()
            if animal is None:
                return Response(
                    {"detail": "Animal introuvable."},
                    status=status.HTTP_404_NOT_FOUND,
                )
        elif batch_id:
            batch = AnimalBatch.objects.filter(id=batch_id, farm=farm).first()
            if batch is None:
                return Response(
                    {"detail": "Lot introuvable."},
                    status=status.HTTP_404_NOT_FOUND,
                )
        else:
            return Response(
                {"detail": "Paramètre animal ou batch requis."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            dossier = build_trace_dossier(farm=farm, animal=animal, batch=batch)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(dossier)


class TraceCertificateListCreateView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    permission_map = {
        "GET": ("animals.view", "batches.view", "sales.view"),
        "POST": ("sales.manage", "animals.update"),
    }

    def get(self, request):
        farm = get_request_farm(request)
        qs = TraceCertificate.objects.filter(farm=farm).select_related(
            "animal", "batch", "customer", "sales_order"
        )
        animal_id = request.query_params.get("animal")
        batch_id = request.query_params.get("batch")
        if animal_id:
            qs = qs.filter(animal_id=animal_id)
        if batch_id:
            qs = qs.filter(batch_id=batch_id)
        return Response(
            {
                "results": TraceCertificateSerializer(qs[:100], many=True).data,
            }
        )

    def post(self, request):
        farm = get_request_farm(request)
        ser = IssueCertificateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        animal = None
        batch = None
        if data.get("animal_id"):
            animal = Animal.objects.filter(id=data["animal_id"], farm=farm).first()
            if animal is None:
                return Response(
                    {"detail": "Animal introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if data.get("batch_id"):
            batch = AnimalBatch.objects.filter(id=data["batch_id"], farm=farm).first()
            if batch is None:
                return Response(
                    {"detail": "Lot introuvable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        customer = None
        if data.get("customer_id"):
            customer = BusinessPartner.objects.filter(
                id=data["customer_id"], farm=farm
            ).first()
        sales_order = None
        if data.get("sales_order_id"):
            sales_order = SalesOrder.objects.filter(
                id=data["sales_order_id"], farm=farm
            ).first()
        try:
            cert = issue_certificate(
                farm=farm,
                user=request.user,
                animal=animal,
                batch=batch,
                customer=customer,
                sales_order=sales_order,
                notes=data.get("notes") or "",
                issued_at=data.get("issued_at"),
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            TraceCertificateSerializer(cert).data, status=status.HTTP_201_CREATED
        )


class TraceCertificateDetailView(FarmQuerysetMixin, generics.RetrieveAPIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "batches.view", "sales.view")
    serializer_class = TraceCertificateSerializer
    queryset = TraceCertificate.objects.select_related(
        "animal", "batch", "customer", "sales_order"
    )
    lookup_field = "id"


class TraceCertificatePdfView(APIView):
    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "batches.view", "sales.view")

    def get(self, request, id):
        farm = get_request_farm(request)
        cert = (
            TraceCertificate.objects.filter(id=id, farm=farm)
            .select_related("animal", "batch", "customer", "sales_order", "farm")
            .first()
        )
        if cert is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        pdf_bytes = build_trace_certificate_pdf(certificate=cert)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = (
            f'attachment; filename="tracabilite-{cert.number}.pdf"'
        )
        return response
