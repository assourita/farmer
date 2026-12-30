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


def ensure_default_species_and_breeds() -> dict:
    species_map = {}
    for code, name in DEFAULT_SPECIES:
        sp, _ = Species.objects.update_or_create(
            code=code,
            defaults={"name": name, "is_active": True},
        )
        species_map[code] = sp

    breeds = []
    for species_code, breed_code, breed_name in DEFAULT_BREEDS:
        breed, _ = Breed.objects.update_or_create(
            farm=None,
            species=species_map[species_code],
            code=breed_code,
            defaults={"name": breed_name, "is_active": True},
        )
        breeds.append(breed)
    return {"species": species_map, "breeds": breeds}
