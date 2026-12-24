import { inPack, PACKS, type CatalogInfo, type FameRange, type GameConfig, type Genre, type YearRange } from '@hitster/contracts';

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
  /** Género editorial. Las canciones sin él solo salen cuando entran todos. */
  genre?: string;
  /** Lo conocida que es en España, de 0 a 10. Sin índice solo sale cuando entran todas. */
  fame?: number;
}

/** Familias mínimas de aviso: equipos × salida + 3 × (objetivo − salida). */
export const catalogWarningSize = (teams: number, targetCards = 10, startingCards = 1) =>
  teams * startingCards + 3 * (targetCards - startingCards);

/** Familias imprescindibles: las de salida y las que le faltan a un equipo para ganar. */
export const minimumDeck = (teams: number, targetCards: number, startingCards: number, extra = 0) =>
  teams * startingCards + extra + targetCards - startingCards;

/** Cartas de ventaja de toda la mesa. */
export const extraCards = (teams: readonly { headStart?: number }[]) => teams.reduce((total, { headStart = 0 }) => total + headStart, 0);

export const inYears = (song: Pick<Song, 'year'>, years?: YearRange | null) =>
  !years || (song.year >= years.from && song.year <= years.to);

export const inGenres = (song: Pick<Song, 'genre'>, genres?: readonly Genre[] | null) =>
  !genres || (!!song.genre && (genres as readonly string[]).includes(song.genre));

export const inFame = (song: Pick<Song, 'fame'>, fame?: FameRange | null) =>
  !fame || (song.fame !== undefined && song.fame >= fame.from && song.fame <= fame.to);

/** Lo que acota las canciones de una partida. Las partidas antiguas no traen paquete. */
export type SongFilters = Pick<GameConfig, 'years' | 'genres' | 'fame'> & Partial<Pick<GameConfig, 'pack'>>;

export const isInPool = (song: Song, { pack, years, genres, fame }: SongFilters) =>
  inYears(song, years) && inGenres(song, genres) && inFame(song, fame) && inPack(song, pack);

export function familyCount(catalog: Catalog, eligible?: ReadonlySet<string>, filters?: SongFilters): number {
  const families = new Set<string>();
  for (const song of catalog.values()) {
    if ((!eligible || eligible.has(song.id)) && (!filters || isInPool(song, filters))) families.add(song.familyId);
  }
  return families.size;
}

/** La revisión más antigua de cada familia: da su año y su género. */
function firstOfFamily(songs: Iterable<Song>): Song[] {
  const first = new Map<string, Song>();
  for (const song of songs) {
    const known = first.get(song.familyId);
    if (!known || song.year < known.year) first.set(song.familyId, song);
  }
  return [...first.values()];
}

/** Familias por año. Una familia cuenta en el año de su primera revisión. */
export function familiesByYear(songs: Iterable<Song>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { year } of firstOfFamily(songs)) counts[year] = (counts[year] ?? 0) + 1;
  return counts;
}

/** Familias por género y año. Las que no tienen género no aparecen. */
export function familiesByGenreYear(songs: Iterable<Song>): Record<string, Record<string, number>> {
  const counts: Record<string, Record<string, number>> = {};
  for (const { genre, year } of firstOfFamily(songs)) {
    if (!genre) continue;
    const row = (counts[genre] ??= {});
    row[year] = (row[year] ?? 0) + 1;
  }
  return counts;
}

/** Familias por índice de conocida, género y año. Las que no tienen índice no aparecen. */
export function familiesByFame(songs: Iterable<Song>): Record<string, Record<string, Record<string, number>>> {
  const counts: Record<string, Record<string, Record<string, number>>> = {};
  for (const { fame, genre = '', year } of firstOfFamily(songs)) {
    if (fame === undefined) continue;
    const row = ((counts[fame] ??= {})[genre] ??= {});
    row[year] = (row[year] ?? 0) + 1;
  }
  return counts;
}

/** Familias de cada paquete. */
export function familiesByPack(songs: Iterable<Song>): CatalogInfo['byPack'] {
  const first = firstOfFamily(songs);
  return Object.fromEntries(PACKS.map((pack) => [pack, first.filter((song) => inPack(song, pack)).length]));
}

export type Catalog = ReadonlyMap<string, Song>;

export function requireSong(catalog: Catalog, id: string): Song {
  const song = catalog.get(id);
  if (!song) throw new Error(`Falta la revisión de catálogo ${id}.`);
  return song;
}
