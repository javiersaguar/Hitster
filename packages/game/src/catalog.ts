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

export function familyCount(catalog: Catalog, eligible?: ReadonlySet<string>): number {
  const families = new Set<string>();
  for (const song of catalog.values()) {
    if (!eligible || eligible.has(song.id)) families.add(song.familyId);
  }
  return families.size;
}

export type Catalog = ReadonlyMap<string, Song>;

export function requireSong(catalog: Catalog, id: string): Song {
  const song = catalog.get(id);
  if (!song) throw new Error(`Falta la revisión de catálogo ${id}.`);
  return song;
}
