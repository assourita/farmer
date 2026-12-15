from .models import Breed, Species


DEFAULT_SPECIES = (
    (Species.Code.CATTLE, "Bovins"),
    (Species.Code.SHEEP, "Ovins"),
    (Species.Code.GOAT, "Caprins"),
    (Species.Code.POULTRY, "Volailles"),
)

DEFAULT_BREEDS = (
    (Species.Code.CATTLE, "ZEBU", "Zébu"),
    (Species.Code.CATTLE, "NDAMA", "N'Dama"),
    (Species.Code.SHEEP, "BALI_BALI", "Bali-Bali"),
    (Species.Code.GOAT, "SAHEL", "Chèvre du Sahel"),
    (Species.Code.POULTRY, "LOCALE", "Poule locale"),
    (Species.Code.POULTRY, "COUCHEUSE", "Poule pondeuse"),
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
