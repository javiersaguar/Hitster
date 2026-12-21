import type { YearRange } from '@hitster/contracts';

export interface Song {
  id: string;
  familyId: string;
  title: string;
  artist: string;
  year: number;
  titleAliases?: string[];
  artistAliases?: string[];
  /** Ruta pública de la miniatura. No revela la carta oculta. */
  cover?: string;
}

/** Familias mínimas de aviso: equipos + 3 × (objetivo − 1). */
export const catalogWarningSize = (teams: number, targetCards = 10) => teams + 3 * (targetCards - 1);

export const inYears = (song: Pick<Song, 'year'>, years?: YearRange | null) =>
  !years || (song.year >= years.from && song.year <= years.to);

export function familyCount(catalog: Catalog, eligible?: ReadonlySet<string>, years?: YearRange | null): number {
  const families = new Set<string>();
  for (const song of catalog.values()) {
    if ((!eligible || eligible.has(song.id)) && inYears(song, years)) families.add(song.familyId);
  }
  return families.size;
}

/** Familias por año. Una familia cuenta en el año de su primera revisión. */
export function familiesByYear(songs: Iterable<Song>): Record<string, number> {
  const years = new Map<string, number>();
  for (const song of songs) {
    const known = years.get(song.familyId);
    if (known === undefined || song.year < known) years.set(song.familyId, song.year);
  }
  const counts: Record<string, number> = {};
  for (const year of years.values()) counts[year] = (counts[year] ?? 0) + 1;
  return counts;
}

export type Catalog = ReadonlyMap<string, Song>;

export function requireSong(catalog: Catalog, id: string): Song {
  const song = catalog.get(id);
  if (!song) throw new Error(`Falta la revisión de catálogo ${id}.`);
  return song;
}
