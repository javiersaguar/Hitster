import type { YearRange } from '@hitster/contracts';
import type { Catalog, Song } from './catalog.ts';
import { requireSong } from './catalog.ts';
import { createRandom, shuffle } from './random.ts';
import { normalize } from './answers.ts';

export interface Deck {
  ids: string[];
  freshCount: number;
  drawn: string[];
  seed: number;
  /** Rango elegido. Reparte el peso de cada década solo entre las que caben. */
  years?: YearRange | null;
}

const decade = (year: number) => Math.floor(year / 10) * 10;
export const targetByDecade = new Map([
  [1950, 100], [1960, 200], [1970, 300], [1980, 500],
  [1990, 700], [2000, 900], [2010, 1200], [2020, 1100],
]);

/** Parte de las cuotas de 5 000 que corresponde a una década dentro del rango. */
function decadeShare(period: number, years?: YearRange | null): number {
  const inside = [...targetByDecade].filter(([start]) => !years || (start + 9 >= years.from && start <= years.to));
  const total = inside.reduce((sum, [, target]) => sum + target, 0);
  return total ? (inside.find(([start]) => start === period)?.[1] ?? 0) / total : 0;
}

export function buildDeck(songs: readonly Song[], recent: readonly string[], seed: number, years?: YearRange | null): Deck {
  const families = new Map<string, Song>();
  for (const song of songs) {
    if (!families.has(song.familyId)) families.set(song.familyId, song);
  }
  const memory = [...new Set(recent)].slice(0, 200);
  const recentSet = new Set(memory);
  const fresh = shuffle([...families.values()].filter((song) => !recentSet.has(song.familyId)), createRandom(seed));
  const olderFirst = memory.toReversed()
    .map((family) => families.get(family))
    .filter((song): song is Song => song !== undefined);
  return { ids: [...fresh, ...olderFirst].map((song) => song.id), freshCount: fresh.length, drawn: [], seed, ...(years ? { years } : {}) };
}

export function pruneDeck(deck: Deck, eligible: ReadonlySet<string>): void {
  deck.freshCount = deck.ids.slice(0, deck.freshCount).filter((id) => eligible.has(id)).length;
  deck.ids = deck.ids.filter((id) => eligible.has(id));
}

export function draw(deck: Deck, catalog: Catalog): string | undefined {
  if (!deck.ids.length) return undefined;
  const random = createRandom(deck.seed + deck.drawn.length);
  const limit = deck.freshCount ? Math.min(deck.freshCount, 32) : Math.min(deck.ids.length, 20);
  let index = Math.floor(random() * limit);
  if (deck.freshCount && deck.drawn.length) {
    const recent = deck.drawn.slice(-10).map((id) => requireSong(catalog, id));
    const artists = new Set(recent.slice(-3).map((song) => normalize(song.artist)));
    const candidates = deck.ids.slice(0, limit).map((id, position) => {
      const song = requireSong(catalog, id);
      const period = decade(song.year);
      const share = decadeShare(period, deck.years);
      const excess = recent.filter((entry) => decade(entry.year) === period).length - recent.length * share;
      return { position, spaced: !artists.has(normalize(song.artist)), weight: 1 / (1 + Math.max(0, excess) * 0.3) };
    });
    const spaced = candidates.filter((candidate) => candidate.spaced);
    const pool = spaced.length ? spaced : candidates;
    let ticket = random() * pool.reduce((total, candidate) => total + candidate.weight, 0);
    for (const candidate of pool) {
      index = candidate.position;
      ticket -= candidate.weight;
      if (ticket <= 0) break;
    }
  }
  const [id] = deck.ids.splice(index, 1);
  if (deck.freshCount) deck.freshCount -= 1;
  deck.drawn.push(id!);
  return id;
}
