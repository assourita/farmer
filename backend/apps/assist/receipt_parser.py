"""Transforme le texte d'un reçu ou d'une facture fournisseur en dépense préremplie."""

import re
import unicodedata
from datetime import date

FEED_WORDS = ("aliment", "provende", "concentre", "son de", "mais", "tourteau", "premix", "granule", "farine")
HEALTH_WORDS = ("vaccin", "vermifuge", "antibio", "veto", "vitamine", "medic")
TOTAL_WORDS = ("net a payer", "total ttc", "montant total", "total a payer", "total", "montant")
SKIP_SUPPLIER = ("facture", "recu", "bon de", "date", "tel", "client")

# 175 000 · 175.000 · 175000 · 1 750 000,00
AMOUNT = re.compile(r"(?<![\d/])(\d{1,3}(?:[ .\u202f\u00a0]\d{3})+|\d{3,9})(?:,\d{2})?(?![\d/])")
DATE = re.compile(r"\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b")
LINE = re.compile(
    r"^(?P<desc>.*?[A-Za-zÀ-ÿ].*?)\s+(?P<qty>\d+(?:[.,]\d+)?)\s*[xX×*]\s*"
    r"(?P<price>\d{1,3}(?:[ .]\d{3})+|\d+)\s+(?P<total>\d{1,3}(?:[ .]\d{3})+|\d+)\s*$"
)


def _plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def _amount(raw: str) -> int:
    return int(re.sub(r"[ .\u202f\u00a0]", "", raw.split(",")[0]))


def _amounts(line: str) -> list[int]:
    return [_amount(m.group(1)) for m in AMOUNT.finditer(line)]


def _date(text: str) -> str | None:
    for m in DATE.finditer(text):
        d, mth, y = (int(x) for x in m.groups())
        if y < 100:
            y += 2000
        try:
            return date(y, mth, d).isoformat()
        except ValueError:
            continue
    return None


def _category(plain: str) -> str:
    if any(w in plain for w in FEED_WORDS):
        return "FEED"
    if any(w in plain for w in HEALTH_WORDS):
        return "HEALTH"
    return "OTHER"


def parse_receipt(text: str) -> dict:
    lines = [l.strip() for l in (text or "").splitlines() if l.strip()]
    plain_all = _plain(text or "")

    supplier = ""
    for l in lines[:4]:
        p = _plain(l)
        if any(p.startswith(w) for w in SKIP_SUPPLIER) or not re.search(r"[a-zA-Z]{3}", l):
            continue
        supplier = l[:120]
        break

    number = ""
    m = re.search(r"(?:facture|recu|bon)\s*(?:n[°o.]?|no)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})", text or "", re.I)
    if m:
        number = m.group(1)

    items = []
    for l in lines:
        lm = LINE.match(l)
        if lm:
            items.append(
                {
                    "description": lm.group("desc").strip(" :-"),
                    "quantity": float(lm.group("qty").replace(",", ".")),
                    "unit_price_xof": _amount(lm.group("price")),
                    "total_xof": _amount(lm.group("total")),
                }
            )

    total = None
    for word in TOTAL_WORDS:
        for l in reversed(lines):
            if word in _plain(l):
                found = [a for a in _amounts(l) if a >= 100]
                if found:
                    total = found[-1]
                    break
        if total:
            break
    if total is None:
        everything = [a for l in lines for a in _amounts(l) if a >= 100]
        total = max(everything) if everything else None

    category = _category(plain_all)
    description = ", ".join(i["description"] for i in items[:3]) or (supplier and f"Achat {supplier}") or ""
    confidence = sum(bool(x) for x in (supplier, total, _date(text or ""), items)) / 4
    return {
        "supplier": supplier,
        "number": number,
        "date": _date(text or ""),
        "total_xof": total,
        "category": category,
        "lines": items,
        "description": description[:200],
        "confidence": round(confidence, 2),
    }
