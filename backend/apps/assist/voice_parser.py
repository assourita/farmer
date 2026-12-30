"""
Comprend une phrase courte dictée sur le terrain, en français ou avec des mots
bambara courants, et la transforme en saisie à confirmer.

Exemples : « 12 plateaux lot A » · « deux morts poulailler 2 » ·
« aliment 3 sacs » · « shɛ kili plato tan ni fila » (12 plateaux d'œufs) ·
« saga kelen sara » (1 mouton mort) · « nɔnɔ litre tan » (10 litres de lait).

Limites : vocabulaire volontairement réduit (œufs, lait, mortalité, aliment, pesée,
vente), nombres jusqu'à 999. Le bambara écrit varie beaucoup (ɛ/è/e, ɔ/o) :
les variantes courantes sont acceptées. Toute saisie est montrée pour
confirmation avant envoi.
"""

import re
import unicodedata

FR_UNITS = {
    "zero": 0, "un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6,
    "sept": 7, "huit": 8, "neuf": 9, "dix": 10, "onze": 11, "douze": 12, "treize": 13,
    "quatorze": 14, "quinze": 15, "seize": 16, "vingt": 20, "trente": 30, "quarante": 40,
    "cinquante": 50, "soixante": 60, "cent": 100, "cents": 100,
}
# Bambara : kelen 1 … kɔnɔntɔn 9, tan 10, mugan 20, bi- 30…90, kɛmɛ 100 ;
# « ni » relie les nombres : tan ni fila = 12, mugan ni duuru = 25.
BM_UNITS = {
    "kelen": 1, "fila": 2, "saba": 3, "naani": 4, "nani": 4, "duuru": 5, "duru": 5,
    "woro": 6, "wooro": 6, "wolonwula": 7, "wolonfila": 7, "segin": 8, "seegin": 8,
    "kononto": 9, "kononton": 9, "tan": 10, "mugan": 20, "keme": 100,
}

INTENTS = {
    "EGGS": ("oeuf", "oeufs", "plateau", "plateaux", "alveole", "ponte", "kili", "shekili", "fan", "plato"),
    "DEATH": ("mort", "morts", "morte", "mortes", "deces", "crevé", "creve", "sara", "salen", "sa"),
    "FEED": ("aliment", "aliments", "provende", "sac", "sacs", "dumuni", "balo"),
    "WEIGHT": ("pesee", "poids", "pese", "peser", "girinya"),
    "SALE": ("vendu", "vendus", "vente", "vendre", "feere", "feereli"),
    "MILK": ("lait", "nono", "litre", "litres"),
}
UNITS = {
    "plateau": "TRAY", "plateaux": "TRAY", "plato": "TRAY", "alveole": "TRAY",
    "oeuf": "EGG", "oeufs": "EGG", "kili": "EGG",
    "kg": "KG", "kilo": "KG", "kilos": "KG",
    "sac": "BAG", "sacs": "BAG", "boro": "BAG",
    "litre": "LITER", "litres": "LITER",
    "tete": "HEAD", "tetes": "HEAD",
}
SPECIES = {
    "poule": "POULTRY", "poules": "POULTRY", "poulet": "POULTRY", "poulets": "POULTRY", "she": "POULTRY",
    "mouton": "SHEEP", "moutons": "SHEEP", "belier": "SHEEP", "saga": "SHEEP",
    "chevre": "GOAT", "chevres": "GOAT", "ba": "GOAT", "bakoro": "GOAT",
    "boeuf": "CATTLE", "vache": "CATTLE", "misi": "CATTLE",
}


TARGET_WORDS = ("lot", "bande", "poulailler", "batiment", "enclos")


def normalize(text: str) -> str:
    text = (text or "").lower().replace("ɛ", "e").replace("ɔ", "o").replace("ŋ", "ng").replace("ɲ", "ny")
    text = text.replace("œ", "oe")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9,.\s-]", " ", text)


def _tokens(text: str) -> list[str]:
    return [t for t in re.split(r"[\s-]+", normalize(text)) if t]


def parse_number(tokens: list[str], start: int) -> tuple[float | None, int]:
    """Lit un nombre (chiffres, français ou bambara) à partir de tokens[start]."""
    if start >= len(tokens):
        return None, start
    tok = tokens[start]
    if re.fullmatch(r"\d+(?:[.,]\d+)?", tok):
        return float(tok.replace(",", ".")), start + 1
    total, i, seen = 0, start, False
    while i < len(tokens):
        t = tokens[i]
        if t == "bi" and i + 1 < len(tokens) and tokens[i + 1] in BM_UNITS:  # bi saba = 30
            total += BM_UNITS[tokens[i + 1]] * 10
            i += 2
            seen = True
        elif t in ("ni", "et") and seen and i + 1 < len(tokens) and (
            tokens[i + 1] in BM_UNITS or tokens[i + 1] in FR_UNITS
        ):
            i += 1
        elif t in BM_UNITS:
            value = BM_UNITS[t]
            total = total * value if value == 100 and total else total + value
            i += 1
            seen = True
        elif t in FR_UNITS:
            value = FR_UNITS[t]
            if value == 100:
                total = (total or 1) * 100
            elif value == 20 and total in (4,):  # quatre-vingt
                total *= 20
            else:
                total += value
            i += 1
            seen = True
        else:
            break
    return (float(total), i) if seen else (None, start)


def parse_command(text: str) -> dict:
    tokens = _tokens(text)
    intent = None
    for name, words in INTENTS.items():
        if any(t in words for t in tokens):
            intent = name
            break

    quantity, unit, i = None, None, 0
    while i < len(tokens):
        value, nxt = parse_number(tokens, i)
        if value is not None and i > 0 and tokens[i - 1] in TARGET_WORDS:
            i = nxt  # « lot 3 » désigne le lot, pas la quantité
            continue
        if value is not None:
            if quantity is None:
                quantity = value
                # Unité juste avant ou juste après le nombre.
                for j in (nxt, i - 1):
                    if 0 <= j < len(tokens) and tokens[j] in UNITS:
                        unit = UNITS[tokens[j]]
                        break
            i = nxt
        else:
            i += 1
    if unit is None:
        unit = next((UNITS[t] for t in tokens if t in UNITS), None)
    if intent is None and unit in ("TRAY", "EGG"):
        intent = "EGGS"

    species = next((SPECIES[t] for t in tokens if t in SPECIES), None)
    m = re.search(r"\b(?:lot|bande|poulailler|batiment|enclos)\s+([a-z0-9-]+)", normalize(text))
    target = m.group(1).upper() if m else ""

    missing = []
    if intent is None:
        missing.append("action")
    if quantity is None:
        missing.append("quantité")
    defaults = {"EGGS": "TRAY", "FEED": "BAG", "WEIGHT": "KG", "DEATH": "HEAD", "SALE": "HEAD", "MILK": "LITER"}
    return {
        "text": text,
        "intent": intent,
        "quantity": quantity,
        "unit": unit or defaults.get(intent),
        "species": species,
        "target": target,
        "missing": missing,
        "confidence": round(1 - len(missing) / 2, 2),
    }
