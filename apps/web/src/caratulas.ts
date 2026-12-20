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

/** Miniatura de la funda. El contrato público aún no envía la carátula. */
export function coverUrl(card: { id: string; title: string; artist: string }): string | null {
  return byId.get(card.id) ?? bySong.get(`${fold(card.title)}|${fold(card.artist)}`) ?? null;
}
