"""
Modèles de plan d'élevage par espèce, inspirés des calendriers courants en
Afrique de l'Ouest. Le vétérinaire de la ferme les complète avec ses propres
protocoles (VaccinationProtocol), ajoutés automatiquement au plan.

Chaque étape : (type, libellé, jour après la mise en place du lot).
"""

from .models import PlannedAction as PA

V, T, W, C = PA.Kind.VACCINE, PA.Kind.TREATMENT, PA.Kind.WEIGHING, PA.Kind.CULL


def _weighings(every: int, until: int, start: int | None = None):
    return [(W, "Pesée de contrôle", d) for d in range(start or every, until + 1, every)]


LAYERS = [
    (V, "Newcastle + Bronchite (HB1)", 7),
    (V, "Gumboro", 14),
    (V, "Gumboro (rappel)", 21),
    (V, "Newcastle (rappel, La Sota)", 28),
    (T, "Déparasitage", 42),
    (V, "Variole aviaire", 56),
    (V, "Newcastle + Bronchite (rappel avant ponte)", 112),
    *_weighings(14, 140),
    (C, "Réforme des pondeuses (≈ 72 semaines)", 504),
]

BROILERS = [
    (V, "Newcastle + Bronchite (HB1)", 7),
    (V, "Gumboro", 14),
    (V, "Newcastle (rappel, La Sota)", 21),
    *_weighings(7, 42),
    (C, "Vente / abattage des poulets de chair", 45),
]

SHEEP = [
    (T, "Déparasitage d'entrée", 0),
    (V, "Pasteurellose", 14),
    (V, "Peste des petits ruminants (PPR)", 30),
    (T, "Déparasitage", 90),
    (V, "Pasteurellose (rappel)", 180),
    *_weighings(30, 180),
    (C, "Vente / embouche terminée", 180),
]

GOATS = [
    (T, "Déparasitage d'entrée", 0),
    (V, "Peste des petits ruminants (PPR)", 30),
    (V, "Pasteurellose", 45),
    (T, "Déparasitage", 90),
    *_weighings(30, 180),
    (C, "Vente", 180),
]

CATTLE = [
    (T, "Déparasitage d'entrée", 0),
    (V, "Charbon symptomatique", 30),
    (V, "Péripneumonie (PPCB)", 45),
    (V, "Pasteurellose", 60),
    (T, "Déparasitage", 120),
    *_weighings(30, 360),
    (C, "Vente / réforme", 365),
]

BROILER_HINTS = ("chair", "cobb", "ross", "broiler", "hubbard")


def template_for(batch):
    code = getattr(batch.species, "code", "")
    if code == "POULTRY":
        text = " ".join(
            filter(None, [batch.name, getattr(batch.breed, "name", ""), batch.observations])
        ).lower()
        return BROILERS if any(h in text for h in BROILER_HINTS) else LAYERS
    return {"SHEEP": SHEEP, "GOAT": GOATS, "CATTLE": CATTLE}.get(code, [])
