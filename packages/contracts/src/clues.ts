import { CLUES } from './clues-data.ts';

const plain = (text: string) => ` ${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** El título sin paréntesis y cada artista por separado: nada de eso puede salir en la pista. */
const spoilers = ({ title, artist }: { title: string; artist: string }) =>
  [title, title.replace(/\(.*?\)|\[.*?\]| - .*/g, ''), artist, ...artist.split(/,|&|\+|\/| (?:y|e|and|x|con|with|feat\.?|ft\.?|featuring) /i)]
    .map(plain)
    .filter((text) => text.trim().length > 1);

/**
 * Una pista al azar sobre el año de la canción, sin nombrarla ni a ella ni a su artista.
 * Las de `used`, de la más antigua a la más reciente, no se repiten hasta gastar las demás.
 */
export function pickClue(
  song: { year: number; title: string; artist: string },
  used: readonly string[],
  random: () => number,
): { id: string; text: string } | null {
  const hidden = spoilers(song);
  const all = (CLUES[song.year]?.trim().split('\n') ?? [])
    .map((text, i) => ({ id: `${song.year}-${i}`, text }))
    .filter(({ text }) => !hidden.some((name) => plain(text).includes(name)));
  const fresh = all.filter(({ id }) => !used.includes(id));
  // Con todas vistas, entre la mitad que hace más que salió.
  const pool = fresh.length ? fresh : all.toSorted((a, b) => used.lastIndexOf(a.id) - used.lastIndexOf(b.id)).slice(0, Math.ceil(all.length / 2));
  return pool[Math.floor(random() * pool.length)] ?? null;
}
