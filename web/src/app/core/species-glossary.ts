/** Aides simples pour distinguer les espèces (utilisateurs non spécialistes). */

export type SpeciesCode = 'CATTLE' | 'SHEEP' | 'GOAT' | 'POULTRY' | string;

export const SPECIES_GLOSSARY: Record<
  string,
  { label: string; hint: string }
> = {
  CATTLE: {
    label: 'Bovins',
    hint: 'Vaches, taureaux, zébus — gros bétail',
  },
  SHEEP: {
    label: 'Ovins',
    hint: 'Moutons et brebis',
  },
  GOAT: {
    label: 'Caprins',
    hint: 'Chèvres et boucs',
  },
  POULTRY: {
    label: 'Volailles',
    hint: 'Poules, coqs, pintades… (pondeuses = œufs)',
  },
  // Tags onboarding wizard (pas les codes Species API)
  BOVINS: {
    label: 'Bovins',
    hint: 'Vaches / zébus — gros bétail',
  },
  OVINS: {
    label: 'Ovins',
    hint: 'Moutons',
  },
  CAPRINS: {
    label: 'Caprins',
    hint: 'Chèvres',
  },
  VOLAILLES: {
    label: 'Volailles',
    hint: 'Poules et autres oiseaux (dont pondeuses)',
  },
};

export function speciesHint(codeOrName: string | null | undefined): string {
  if (!codeOrName) return '';
  const key = codeOrName.trim().toUpperCase();
  if (SPECIES_GLOSSARY[key]) return SPECIES_GLOSSARY[key].hint;
  // match by French name
  for (const entry of Object.values(SPECIES_GLOSSARY)) {
    if (entry.label.toLowerCase() === codeOrName.trim().toLowerCase()) {
      return entry.hint;
    }
  }
  return '';
}

export function speciesOptionLabel(
  code: string,
  name: string
): string {
  const hint = speciesHint(code) || speciesHint(name);
  return hint ? `${name} — ${hint}` : name;
}
