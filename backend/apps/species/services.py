from .models import Breed, Species


DEFAULT_SPECIES = (
    (Species.Code.CATTLE, "Bovins"),
    (Species.Code.SHEEP, "Ovins"),
    (Species.Code.GOAT, "Caprins"),
    (Species.Code.POULTRY, "Volailles"),
)

# Races élevées au Mali : locales, voisines (Maure, Azawak) et croisements laitiers.
DEFAULT_BREEDS = (
    (Species.Code.CATTLE, "ZEBU", "Zébu"),
    (Species.Code.CATTLE, "ZEBU_PEUL", "Zébu peul"),
    (Species.Code.CATTLE, "ZEBU_MAURE", "Zébu maure"),
    (Species.Code.CATTLE, "AZAWAK", "Zébu Azawak"),
    (Species.Code.CATTLE, "NDAMA", "N'Dama"),
    (Species.Code.CATTLE, "MERE", "Méré (zébu × N'Dama)"),
    (Species.Code.CATTLE, "METIS_LAITIER", "Métisse laitière"),
    (Species.Code.SHEEP, "BALI_BALI", "Bali-Bali"),
    (Species.Code.SHEEP, "TORONKE", "Toronké"),
    (Species.Code.SHEEP, "MAURE", "Mouton maure"),
    (Species.Code.SHEEP, "DJALLONKE", "Djallonké"),
    (Species.Code.SHEEP, "LADOUM", "Ladoum"),
    (Species.Code.GOAT, "SAHEL", "Chèvre du Sahel"),
    (Species.Code.GOAT, "NAINE", "Chèvre naine (Djallonké)"),
    (Species.Code.GOAT, "ROUSSE_MARADI", "Rousse de Maradi"),
    (Species.Code.POULTRY, "LOCALE", "Poule locale"),
    (Species.Code.POULTRY, "COUCHEUSE", "Poule pondeuse"),
    (Species.Code.POULTRY, "CHAIR", "Poulet de chair"),
    (Species.Code.POULTRY, "PINTADE", "Pintade"),
)


def _keep(obj, name):
    """Remet le nom de référence, sans écrire quand rien n'a changé."""
    if obj.name != name or not obj.is_active:
        obj.name, obj.is_active = name, True
        obj.save()
    return obj


def ensure_default_species_and_breeds() -> dict:
    known = {sp.code: sp for sp in Species.objects.all()}
    species_map = {}
    for code, name in DEFAULT_SPECIES:
        species_map[code] = (
            _keep(known[code], name)
            if code in known
            else Species.objects.create(code=code, name=name, is_active=True)
        )

    shared = {(b.species_id, b.code): b for b in Breed.objects.filter(farm=None)}
    breeds = []
    for species_code, code, name in DEFAULT_BREEDS:
        species = species_map[species_code]
        found = shared.get((species.pk, code))
        breeds.append(
            _keep(found, name)
            if found
            else Breed.objects.create(
                farm=None, species=species, code=code, name=name, is_active=True
            )
        )
    return {"species": species_map, "breeds": breeds}
