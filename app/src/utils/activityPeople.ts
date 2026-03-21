/**
 * Libellé « nombre de personnes » pour cartes / classement.
 * - Plage (max > min) : toujours affichée, ex. « 1–8 pers. »
 * - Valeur unique : affichée seulement si ≠ 1 (le défaut reste masqué)
 */
export function formatActivityPeopleLabel(
  minPeople?: number | null,
  maxPeople?: number | null,
): string | null {
  const min =
    typeof minPeople === "number" && Number.isFinite(minPeople) && minPeople >= 1
      ? Math.floor(minPeople)
      : null;
  if (min == null) return null;
  const max =
    typeof maxPeople === "number" && Number.isFinite(maxPeople) && maxPeople >= 1
      ? Math.floor(maxPeople)
      : null;

  const isRange = max != null && max > min;
  if (isRange) {
    return `${min}–${max} pers.`;
  }
  if (min === 1) return null;
  return `${min} pers.`;
}

/**
 * Libellé effectif pour zones détaillées (ex. ligne agrandie du classement) :
 * affiche toujours une valeur lisible, y compris « 1 pers. » pour le défaut.
 */
export function formatActivityPeopleLabelDetail(
  minPeople?: number | null,
  maxPeople?: number | null,
): string | null {
  const min =
    typeof minPeople === "number" && Number.isFinite(minPeople) && minPeople >= 1
      ? Math.floor(minPeople)
      : null;
  if (min == null) return null;
  const max =
    typeof maxPeople === "number" && Number.isFinite(maxPeople) && maxPeople >= 1
      ? Math.floor(maxPeople)
      : null;

  const isRange = max != null && max > min;
  if (isRange) {
    return `${min}–${max} pers.`;
  }
  return `${min} pers.`;
}
