import { demoSongs } from './simulador/catalogo';

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const byId = new Map(demoSongs.map((song) => [song.id, `/caratulas/${song.id}.svg`]));
const bySong = new Map(demoSongs.map((song) => [`${fold(song.title)}|${fold(song.artist)}`, `/caratulas/${song.id}.svg`]));

let ask: ((path: string) => Promise<string | null>) | null = null;
const asked = new Map<string, Promise<string | null>>();
const failed = new Set<string>();

/** En un mando: cómo pedir a la pantalla una carátula que solo tiene ella. */
export function askCoversWith(source: (path: string) => Promise<string | null>): void {
  ask = source;
  // Con una conexión nueva se vuelven a pedir las que no llegaron.
  for (const cover of failed) asked.delete(cover);
  failed.clear();
}

/** La carátula pedida a la pantalla, o null si este dispositivo puede cargarla por su cuenta. */
export function remoteCover(cover: string | null): Promise<string | null> | null {
  if (!ask || !cover?.startsWith('/paquete/')) return null;
  let found = asked.get(cover);
  if (!found) {
    found = ask(cover).catch(() => {
      failed.add(cover);
      return null;
    });
    asked.set(cover, found);
  }
  return found;
}

/** Miniatura de la funda. Prefiere la ruta que envía el catálogo. */
export function coverUrl(card: { id: string; title: string; artist: string; cover?: string }): string | null {
  return card.cover ?? byId.get(card.id) ?? bySong.get(`${fold(card.title)}|${fold(card.artist)}`) ?? null;
}
