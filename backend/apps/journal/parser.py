"""Repère les chiffres d'un message WhatsApp pour aider le gérant à les reporter.

« Œufs collectés : 145 / Œufs cassés : 4 / Poules malades : 2 / Aliment restant :
3 sacs / Mortalité : 0 » donne cinq lignes, chacune avec l'écran où la saisir.
Rien n'est enregistré tout seul : le gérant vérifie et confirme.
"""

from __future__ import annotations

import re

from apps.assist.voice_parser import normalize

_NUMBER = re.compile(r"\d+(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+(?:[.,]\d+)?")

# (code, libellé, activité, mots dont l'un doit figurer, mots exigés en plus)
RULES = (
    ("EGGS_BROKEN", "Œufs cassés", "EGGS", ("casse", "casses", "fele", "feles"), ()),
    ("DEATHS", "Mortalité", "LIVESTOCK", ("mortalite", "mort", "morts", "morte", "mortes", "deces"), ()),
    ("SICK", "Malades", "HEALTH", ("malade", "malades"), ()),
    ("BIRTHS", "Naissances", "LIVESTOCK", ("naissance", "naissances", "mise bas", "nouveau ne", "nouveaux nes"), ()),
    ("MILK_LOST", "Lait perdu", "MILK", ("lait",), ("perdu", "perdus", "verse", "renverse", "tourne", "perte", "pertes")),
    ("MILK", "Lait trait", "MILK", ("lait", "traite", "litres de lait"), ()),
    ("FEED_LEFT", "Aliment restant", "FEED", ("aliment", "aliments", "provende", "son", "mais", "tourteau"), ("restant", "restants", "reste", "stock")),
    ("FEED_USED", "Aliment consommé", "FEED", ("aliment", "aliments", "provende", "son", "tourteau"), ()),
    ("EGGS", "Œufs collectés", "EGGS", ("oeuf", "oeufs", "plateau", "plateaux", "ponte", "collecte"), ()),
)
UNITS = (
    ("plateau", "plateau"), ("plateaux", "plateau"), ("alveole", "plateau"), ("alveoles", "plateau"),
    ("sac", "sac"), ("sacs", "sac"), ("tonne", "tonne"), ("tonnes", "tonne"),
    ("kg", "kg"), ("kilo", "kg"), ("kilos", "kg"),
    ("litre", "litre"), ("litres", "litre"), ("l", "litre"),
    ("carton", "carton"), ("cartons", "carton"),
)
DEFAULT_UNIT = {"EGGS": "œuf", "EGGS_BROKEN": "œuf", "MILK": "litre", "MILK_LOST": "litre"}


def _has(words, text: str) -> bool:
    return any(re.search(rf"\b{re.escape(w)}\b", text) for w in words)


def parse_report(text: str) -> list[dict]:
    """Une ligne reconnue par information chiffrée du message."""
    rows = []
    # Une information par ligne ou entre « / », « ; » et virgules suivies d'un mot.
    for raw in re.split(r"[\n;/|]+|,(?=\s*[^\d\s])", text or ""):
        part = raw.strip(" \t-•*·.")
        plain = normalize(part)
        found = _NUMBER.findall(part)
        if not plain or not found:
            continue
        rule = next(
            (r for r in RULES if _has(r[3], plain) and (not r[4] or _has(r[4], plain))), None
        )
        if rule is None:
            continue
        # « Lot 2 : 145 œufs » : le nombre qui suit « lot » désigne le lot.
        numbers = re.sub(r"(?i)\b(lot|bande|poulailler|b[âa]timent|enclos)\s*[nN°]*\s*\w+", " ", part)
        values = _NUMBER.findall(numbers) or found
        code, label, activity = rule[:3]
        unit = next((u for word, u in UNITS if _has((word,), plain)), "")
        if not unit and re.search(r"\d\s*l\b", plain):
            unit = "litre"
        rows.append(
            {
                "code": code,
                "label": label,
                "activity": activity,
                "quantity": float(re.sub(r"[ \u00a0\u202f]", "", values[0]).replace(",", ".")),
                "unit": unit or DEFAULT_UNIT.get(code, "tête"),
                "text": part,
            }
        )
    return rows


def main_activity(rows: list[dict]) -> str:
    activities = [row["activity"] for row in rows]
    return max(activities, key=activities.count) if activities else "OTHER"
