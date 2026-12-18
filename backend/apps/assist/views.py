from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.permissions.rbac import HasFarmPermission

from .providers import ProviderError, ocr_backend, read_image_text, stt_backend, transcribe
from .receipt_parser import parse_receipt
from .voice_parser import parse_command

MAX_IMAGE = 8 * 1024 * 1024
MAX_AUDIO = 10 * 1024 * 1024


class ReceiptReadView(APIView):
    """Photo d'une facture d'aliment → dépense préremplie, à vérifier avant d'enregistrer."""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = ("treasury.manage", "purchases.approve", "inventory.manage", "invoices.manage")
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        image = request.FILES.get("image")
        text = request.data.get("text") or ""
        if image is None and not text:
            return Response({"detail": "Joignez la photo du reçu."}, status=status.HTTP_400_BAD_REQUEST)
        if image is not None:
            if image.size > MAX_IMAGE:
                return Response({"detail": "Photo trop lourde (8 Mo maximum)."}, status=413)
            if not (image.content_type or "").startswith("image/"):
                return Response({"detail": "Envoyez une image (JPEG ou PNG)."}, status=400)
            try:
                text = read_image_text(image.read(), image.content_type)
            except ProviderError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response(
            {"backend": ocr_backend(), "sandbox": ocr_backend() == "fake", "text": text, "draft": parse_receipt(text)}
        )


class VoiceCommandView(APIView):
    """Enregistrement (ou texte dicté) → saisie proposée : œufs, mortalité, aliment…"""

    permission_classes = [IsAuthenticated, HasFarmPermission]
    required_any_permissions = (
        "eggs.record", "batches.manage", "inventory.issue", "health.report", "animals.update",
    )
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        audio = request.FILES.get("audio")
        text = (request.data.get("text") or request.data.get("transcript") or "").strip()
        if audio is not None:
            if audio.size > MAX_AUDIO:
                return Response({"detail": "Enregistrement trop long."}, status=413)
            try:
                text = transcribe(
                    audio.read(), filename=audio.name or "audio.m4a",
                    content_type=audio.content_type or "audio/m4a", transcript=text,
                ).strip()
            except ProviderError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if not text:
            return Response({"detail": "Rien n'a été compris. Réessayez en parlant près du téléphone."}, status=400)
        return Response({"backend": stt_backend(), "command": parse_command(text)})
