import { PACK_SONGS } from './packs-data.ts';

/**
 * Paquetes de canciones. Cada uno es una parte del catálogo con su paleta; sin
 * paquete, sale todo. Los demás filtros acotan dentro del paquete elegido.
 */
export const PACKS = ['temazos', 'espanol', 'discoteca', 'urbano', 'ninos', 'verbena', 'guateque', 'rock', 'navidad'] as const;
export type PackId = (typeof PACKS)[number];
/** Los que se deciden canción a canción, en `packs-data.ts`. Los otros salen de una regla. */
export type ListedPack = Exclude<PackId, 'temazos' | 'guateque'>;

/** Desde qué índice de conocida es un temazo, y hasta qué año llega el guateque. */
const HIT_FAME = 8;
const LAST_GUATEQUE_YEAR = 1979;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const KEY_LENGTH = 4;

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Huella corta de una canción por su artista y su título. No depende del
 * identificador, así que vale igual para la API y para un paquete ya importado.
 */
export function songKey({ artist, title }: { artist: string; title: string }): string {
  const text = `${plain(artist)}|${plain(title)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  hash = (hash >>> 24) ^ (hash & 0xffffff);
  let key = '';
  for (let shift = 18; shift >= 0; shift -= 6) key += ALPHABET[(hash >>> shift) & 63];
  return key;
}

const sets = new Map<ListedPack, Set<string>>();
function songsOf(pack: ListedPack): Set<string> {
  let set = sets.get(pack);
  if (!set) {
    const keys = PACK_SONGS[pack];
    set = new Set(Array.from({ length: keys.length / KEY_LENGTH }, (_, i) => keys.substr(i * KEY_LENGTH, KEY_LENGTH)));
    sets.set(pack, set);
  }
  return set;
}

/** La huella se pide en cada recuento: se calcula una vez por canción. */
const known = new Map<string, string>();
function keyOf(song: { artist: string; title: string }): string {
  const id = `${song.artist}\n${song.title}`;
  let key = known.get(id);
  if (!key) known.set(id, (key = songKey(song)));
  return key;
}

export interface PackableSong {
  artist: string;
  title: string;
  year: number;
  fame?: number;
}

export function inPack(song: PackableSong, pack?: PackId | null): boolean {
  if (!pack) return true;
  if (pack === 'temazos') return song.fame !== undefined && song.fame >= HIT_FAME;
  if (pack === 'guateque') return song.year <= LAST_GUATEQUE_YEAR;
  return songsOf(pack).has(keyOf(song));
}
