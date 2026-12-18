"""Vérification publique d'un animal par QR code.

Le QR porte un jeton signé (``django.core.signing``) qui contient l'identifiant
de l'animal : impossible à deviner ou à modifier. La page publique n'affiche
que ce qu'un acheteur doit voir — identité de l'animal, ferme, actes sanitaires
validés, certificats — jamais les prix, les coûts ni les noms du personnel.
"""

from __future__ import annotations

from datetime import date

from django.conf import settings
from django.core import signing
from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.common.api import get_request_farm
from apps.health.models import HealthRecord
from apps.livestock.models import Animal
from apps.permissions.rbac import HasFarmPermission

from .models import TraceCertificate

SALT = "farm-manager.animal-verify"
PUBLIC_TYPES = (
    HealthRecord.RecordType.VACCINATION,
    HealthRecord.RecordType.TREATMENT,
    HealthRecord.RecordType.CONSULTATION,
    HealthRecord.RecordType.INTERVENTION,
)


def make_token(animal: Animal) -> str:
    return signing.dumps(str(animal.id), salt=SALT, compress=True)


def read_token(token: str) -> str | None:
    try:
        return signing.loads(token, salt=SALT)
    except signing.BadSignature:
        return None


def public_url(token: str) -> str:
    base = (getattr(settings, "FRONTEND_URL", "") or "").rstrip("/")
    return f"{base}/verifier/{token}"


def _age_months(animal: Animal) -> int | None:
    if animal.birth_date:
        d = date.today()
        return (d.year - animal.birth_date.year) * 12 + d.month - animal.birth_date.month
    return animal.estimated_age_months


class VerifyLinkView(APIView):
    """Lien et jeton du QR d'un animal (pour l'imprimer ou le coller sur la boucle)."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "health.view")

    def get(self, request, id):
        farm = get_request_farm(request)
        animal = Animal.objects.filter(farm=farm, id=id).first()
        if animal is None:
            return Response({"detail": "Animal introuvable."}, status=status.HTTP_404_NOT_FOUND)
        token = make_token(animal)
        return Response({"token": token, "url": public_url(token)})


def qr_svg(data: str, size: int = 220) -> str:
    from reportlab.graphics import renderSVG
    from reportlab.graphics.barcode.qr import QrCodeWidget
    from reportlab.graphics.shapes import Drawing

    widget = QrCodeWidget(data, barLevel="M")
    widget.barWidth = size
    widget.barHeight = size
    drawing = Drawing(size, size)
    drawing.add(widget)
    return renderSVG.drawToString(drawing)


class VerifyQrView(APIView):
    """QR code (SVG) de la fiche publique de l'animal, prêt à imprimer."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "health.view")

    def get(self, request, id):
        farm = get_request_farm(request)
        animal = Animal.objects.filter(farm=farm, id=id).first()
        if animal is None:
            return Response({"detail": "Animal introuvable."}, status=status.HTTP_404_NOT_FOUND)
        svg = qr_svg(public_url(make_token(animal)))
        return HttpResponse(svg, content_type="image/svg+xml")


class VerifyThrottle(AnonRateThrottle):
    rate = "120/hour"


class PublicVerifyView(APIView):
    """Fiche publique d'un animal (lecture seule, sans connexion)."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes = [VerifyThrottle]

    def get(self, request, token):
        animal_id = read_token(token)
        animal = (
            Animal.objects.select_related("farm", "species", "breed")
            .filter(id=animal_id)
            .first()
            if animal_id
            else None
        )
        if animal is None:
            return Response(
                {"detail": "QR code inconnu ou falsifié : cet animal ne peut pas être vérifié."},
                status=status.HTTP_404_NOT_FOUND,
            )
        acts = (
            HealthRecord.objects.filter(
                animal=animal,
                record_type__in=PUBLIC_TYPES,
                validation_status=HealthRecord.ValidationStatus.VALIDATED,
            )
            .order_by("-recorded_at")[:30]
        )
        certificates = TraceCertificate.objects.filter(animal=animal).order_by("-issued_at")[:5]
        farm = animal.farm
        return Response(
            {
                "verified": True,
                "farm": {
                    "name": farm.name,
                    "region": ", ".join(x for x in (farm.city, farm.region) if x),
                },
                "animal": {
                    "internal_id": animal.internal_id,
                    "tag_number": animal.tag_number,
                    "name": animal.name,
                    "species": animal.species.name if animal.species_id else "",
                    "breed": animal.breed.name if animal.breed_id else "",
                    "sex": animal.get_sex_display(),
                    "age_months": _age_months(animal),
                    "status": animal.get_status_display(),
                    "weight_kg": str(animal.current_weight_kg) if animal.current_weight_kg else None,
                    "photo": request.build_absolute_uri(animal.photo.url) if animal.photo else None,
                },
                "health": [
                    {
                        "date": a.recorded_at.isoformat(),
                        "type": a.get_record_type_display(),
                        "product": a.medication or a.diagnosis or "",
                        "next_date": a.next_action_at.isoformat() if a.next_action_at else None,
                    }
                    for a in acts
                ],
                "last_vaccination": next(
                    (a.recorded_at.isoformat() for a in acts if a.record_type == HealthRecord.RecordType.VACCINATION),
                    None,
                ),
                "certificates": [
                    {"number": c.number, "issued_at": c.issued_at.isoformat()} for c in certificates
                ],
            }
        )


class ResolveQrView(APIView):
    """Scan mobile : un QR de vérification (lien ou jeton) → l'animal de la ferme."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("animals.view", "health.view", "health.report")

    def get(self, request):
        code = (request.query_params.get("code") or "").strip()
        token = code.rstrip("/").rsplit("/verifier/", 1)[-1] if "/verifier/" in code else code
        animal_id = read_token(token) if token else None
        farm = get_request_farm(request)
        animal = Animal.objects.filter(farm=farm, id=animal_id).first() if animal_id else None
        if animal is None:
            # Repli : boucle ou identifiant imprimé en clair.
            animal = Animal.objects.filter(farm=farm, tag_number__iexact=code).first() or Animal.objects.filter(
                farm=farm, internal_id__iexact=code
            ).first()
        if animal is None:
            return Response({"detail": "QR inconnu dans cette ferme."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"animal_id": str(animal.id), "internal_id": animal.internal_id, "name": animal.name})
