import type { AudioMode } from '../contrato/tipos';
import type { CatalogSong } from '../simulador/catalogo';
import { readTar } from './tar';

/**
 * Paquete sin conexión: catálogo, cortes y fundas guardados en el propio
 * dispositivo. Se importa una vez desde un archivo .tar (por ejemplo, pasado al
 * iPad con AirDrop o por cable) y desde entonces se juega sin red. El audio no
 * pasa por ningún servidor.
 */
export const PACK_CACHE = 'hitster-paquete-v1';
/** Prefijo de las rutas del paquete. El service worker las sirve desde la caché. */
export const PACK_PREFIX = '/paquete/';
const CATALOG = 'catalogo.json';

export interface PackSong {
  id: string;
  title: string;
  artist: string;
  year: number;
  genre?: string;
  fame?: number;
  titleAliases?: string[];
  artistAliases?: string[];
  /** Rutas dentro del paquete, como `audio/<revisión>-intro.mp3`. */
  intro: string;
  iconic: string;
  cover?: string;
}

export interface PackCatalog {
  version: 1;
  created: string;
  songs: PackSong[];
}

export interface PackProgress {
  bytes: number;
  total: number;
  files: number;
}

const types: Record<string, string> = { mp3: 'audio/mpeg', jpg: 'image/jpeg', json: 'application/json' };
const typeOf = (name: string) => types[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
const safeName = /^(?:audio|covers)\/[\w-]+\.(?:mp3|jpg)$/;

export const packSupported = () => typeof caches !== 'undefined';

/** Catálogo del paquete instalado, o null si no hay ninguno completo. */
export async function installedPack(): Promise<PackCatalog | null> {
  if (!packSupported()) return null;
  try {
    // Abrir la caché la crearía vacía: primero se mira si existe.
    if (!(await caches.has(PACK_CACHE))) return null;
    const response = await (await caches.open(PACK_CACHE)).match(PACK_PREFIX + CATALOG);
    return response ? parseCatalog(await response.text()) : null;
  } catch {
    return null;
  }
}

export function parseCatalog(json: string): PackCatalog {
  const data = JSON.parse(json) as Partial<PackCatalog>;
  if (data.version !== 1 || !Array.isArray(data.songs)) throw new Error('Este archivo no es un paquete de canciones.');
  for (const song of data.songs) {
    if (!song || typeof song.id !== 'string' || typeof song.title !== 'string' || typeof song.artist !== 'string'
      || !Number.isInteger(song.year) || !safeName.test(song.intro) || !safeName.test(song.iconic)
      || (song.cover !== undefined && !safeName.test(song.cover))) {
      throw new Error('El catálogo del paquete tiene una canción mal formada.');
    }
  }
  return data as PackCatalog;
}

/** Canciones del paquete tal como las usa el motor del navegador. */
export function packSongs(pack: PackCatalog): CatalogSong[] {
  return pack.songs.map(({ intro: _intro, iconic: _iconic, cover, ...song }) => ({
    ...song,
    ...(cover ? { cover: PACK_PREFIX + cover } : {}),
  }));
}

/** URL de `<audio>` con un corte del paquete. Safari reproduce bien los blob:. */
export function packAudio(pack: PackCatalog) {
  const byId = new Map(pack.songs.map((song) => [song.id, song]));
  return async (song: { id: string }, kind: AudioMode): Promise<string> => {
    const entry = byId.get(song.id);
    const file = entry && (kind === 'intro' ? entry.intro : entry.iconic);
    const response = file && (await (await caches.open(PACK_CACHE)).match(PACK_PREFIX + file));
    if (!response) throw new Error('Este corte no está en el paquete.');
    return URL.createObjectURL(await response.blob());
  };
}

/**
 * Copia el paquete a la caché del dispositivo. Lo ya copiado se salta, así que
 * un import interrumpido se puede repetir. El catálogo se guarda el último: hasta
 * entonces el paquete no cuenta como instalado.
 */
export async function importPack(file: File, onProgress?: (progress: PackProgress) => void): Promise<PackCatalog> {
  if (!packSupported()) throw new Error('Este navegador no permite guardar canciones sin conexión.');
  // Pide que el sistema no borre el paquete cuando falte espacio.
  await navigator.storage?.persist?.().catch(() => false);
  const cache = await caches.open(PACK_CACHE);
  let catalog: PackCatalog | null = null;
  const stored = new Set<string>();
  let files = 0;
  let bytes = 0;
  try {
    for await (const entry of readTar(file.stream(), (consumed) => (bytes = consumed))) {
      files += 1;
      if (entry.name === CATALOG) {
        catalog = parseCatalog(new TextDecoder().decode(entry.data));
      } else if (safeName.test(entry.name)) {
        const key = PACK_PREFIX + entry.name;
        if (!(await cache.match(key))) {
          await cache.put(key, new Response(new Blob([entry.data as BlobPart], { type: typeOf(entry.name) }), {
            headers: { 'Content-Type': typeOf(entry.name) },
          }));
        }
        stored.add(entry.name);
      }
      if (files % 25 === 0) onProgress?.({ bytes, total: file.size, files });
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new Error('No queda espacio en el dispositivo para el paquete completo.');
    }
    throw error;
  }
  onProgress?.({ bytes: file.size, total: file.size, files });
  if (!catalog) throw new Error('Este archivo no es un paquete de canciones.');
  const complete = catalog.songs.filter((song) =>
    stored.has(song.intro) && stored.has(song.iconic) && (!song.cover || stored.has(song.cover)));
  if (complete.length < catalog.songs.length) {
    throw new Error(`Faltan cortes de ${catalog.songs.length - complete.length} canciones en el paquete.`);
  }
  await cache.put(PACK_PREFIX + CATALOG, new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }));
  // Al actualizar, lo que ya no está en el paquete nuevo deja de ocupar sitio.
  const used = new Set([CATALOG, ...catalog.songs.flatMap((song) => [song.intro, song.iconic, song.cover ?? ''])]);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (!used.has(path.slice(PACK_PREFIX.length))) await cache.delete(request);
  }
  return catalog;
}

/** Partida y memoria del grupo del modo sin conexión, aparte de las de la demo. */
export const PACK_KEYS = { game: 'hitster.paquete.partida', history: 'hitster.paquete.historial' };

/** Borra el paquete, su espacio y la partida que dependía de él. */
export async function removePack(): Promise<void> {
  if (packSupported()) await caches.delete(PACK_CACHE);
  localStorage.removeItem(PACK_KEYS.game);
  localStorage.removeItem(PACK_KEYS.history);
}

/** Espacio usado y disponible del sitio, si el navegador lo informa. */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  return estimate?.usage !== undefined && estimate.quota !== undefined ? { usage: estimate.usage, quota: estimate.quota } : null;
}
