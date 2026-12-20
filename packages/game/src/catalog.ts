export interface Song {
  id: string;
  familyId: string;
  title: string;
  artist: string;
  year: number;
  titleAliases?: string[];
  artistAliases?: string[];
}

export type Catalog = ReadonlyMap<string, Song>;

export function requireSong(catalog: Catalog, id: string): Song {
  const song = catalog.get(id);
  if (!song) throw new Error(`Falta la revisión de catálogo ${id}.`);
  return song;
}
