/** Normaliza como pide PLAN.md 2: Unicode, mayúsculas, tildes, espacios y puntuación. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' y ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function matches(given: string, accepted: readonly string[]): boolean {
  const value = normalize(given);
  return value !== '' && accepted.some((option) => normalize(option) === value);
}
