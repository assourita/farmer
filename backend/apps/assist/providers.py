"""
Fournisseurs externes interchangeables, choisis par variables d'environnement.

Lecture de reçus (OCR) — OCR_BACKEND :
  fake (défaut)   texte d'exemple, pour le développement et les tests
  google_vision   Google Cloud Vision, clé OCR_API_KEY
  http            passerelle maison : POST de l'image sur OCR_HTTP_URL,
                  réponse JSON {"text": "..."} (OCR_API_KEY en Bearer)

Reconnaissance vocale — STT_BACKEND :
  fake (défaut)   renvoie le champ « transcript » envoyé avec l'audio
  openai          API Whisper (STT_API_KEY, STT_MODEL, défaut whisper-1)
  http            passerelle maison : POST de l'audio sur STT_HTTP_URL,
                  réponse JSON {"text": "..."}
"""

import base64
import json
import os
import urllib.request

FAKE_RECEIPT = """PROVENDERIE DU SAHEL SARL
Bamako - Sotuba  Tel 20 22 33 44
FACTURE N° F-2026-0412
Date : 14/12/2026
Aliment ponte (sac 50 kg)   10 x 17 500   175 000
Concentré poulet chair       2 x 21 000    42 000
Transport                                   5 000
TOTAL TTC                                 222 000 FCFA
"""


class ProviderError(Exception):
    pass


def _post(url, data: bytes, headers: dict, timeout=30) -> dict:
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as exc:  # réseau, quota, JSON invalide
        raise ProviderError(f"Service indisponible : {exc.__class__.__name__}") from exc


def ocr_backend() -> str:
    return (os.environ.get("OCR_BACKEND") or "fake").strip().lower()


def stt_backend() -> str:
    return (os.environ.get("STT_BACKEND") or "fake").strip().lower()


def read_image_text(image: bytes, content_type: str = "image/jpeg") -> str:
    backend = ocr_backend()
    key = os.environ.get("OCR_API_KEY", "")
    if backend == "fake":
        return FAKE_RECEIPT
    if backend == "google_vision":
        if not key:
            raise ProviderError("OCR_API_KEY manquante.")
        body = json.dumps(
            {
                "requests": [
                    {
                        "image": {"content": base64.b64encode(image).decode()},
                        "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
                        "imageContext": {"languageHints": ["fr"]},
                    }
                ]
            }
        ).encode()
        res = _post(
            f"https://vision.googleapis.com/v1/images:annotate?key={key}",
            body, {"Content-Type": "application/json"},
        )
        try:
            return res["responses"][0].get("fullTextAnnotation", {}).get("text", "")
        except (KeyError, IndexError) as exc:
            raise ProviderError("Réponse OCR inattendue.") from exc
    if backend == "http":
        url = os.environ.get("OCR_HTTP_URL", "")
        if not url:
            raise ProviderError("OCR_HTTP_URL manquante.")
        headers = {"Content-Type": content_type}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        return str(_post(url, image, headers).get("text", ""))
    raise ProviderError(f"OCR_BACKEND inconnu : {backend}")


def transcribe(audio: bytes | None, *, filename="audio.m4a", content_type="audio/m4a", transcript="") -> str:
    backend = stt_backend()
    if backend == "fake":
        return transcript
    if not audio:
        raise ProviderError("Aucun enregistrement reçu.")
    if backend == "openai":
        key = os.environ.get("STT_API_KEY", "")
        if not key:
            raise ProviderError("STT_API_KEY manquante.")
        boundary = "----fmvoice"
        model = os.environ.get("STT_MODEL", "whisper-1")
        parts = [
            f'--{boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n{model}\r\n'.encode(),
            f'--{boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\nfr\r\n'.encode(),
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n"
            ).encode() + audio + b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
        res = _post(
            "https://api.openai.com/v1/audio/transcriptions",
            b"".join(parts),
            {"Authorization": f"Bearer {key}", "Content-Type": f"multipart/form-data; boundary={boundary}"},
            timeout=60,
        )
        return str(res.get("text", ""))
    if backend == "http":
        url = os.environ.get("STT_HTTP_URL", "")
        if not url:
            raise ProviderError("STT_HTTP_URL manquante.")
        headers = {"Content-Type": content_type}
        if os.environ.get("STT_API_KEY"):
            headers["Authorization"] = f"Bearer {os.environ['STT_API_KEY']}"
        return str(_post(url, audio, headers, timeout=60).get("text", ""))
    raise ProviderError(f"STT_BACKEND inconnu : {backend}")
