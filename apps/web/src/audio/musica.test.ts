import { describe, expect, it, vi } from 'vitest';
import type { GameView } from '../contrato/tipos';

vi.mock('./useReproductor', () => ({ currentPlayer: () => ({ subscribe: () => () => undefined, getState: () => ({ volume: 1 }) }) }));
const { nextLap } = await import('./musica');
const { winningSongs } = await import('./useMusica');

const won = (...sources: string[]) => ({
  outcome: { kind: 'winner', teamId: 'e1', via: 'placement' },
  teams: [{ id: 'e1', cards: sources.map((source, i) => ({ id: `c${i}`, source })) }],
}) as unknown as GameView;

describe('música del final', () => {
  it('suenan las cartas acertadas, no las de salida ni las compradas', () => {
    expect(winningSongs(won('initial', 'placement', 'purchase', 'challenge'))).toEqual(['c1', 'c3']);
    expect(winningSongs(won('initial', 'purchase'))).toEqual(['c0', 'c1']);
    expect(winningSongs({ outcome: { kind: 'deck_exhausted' }, teams: [] } as unknown as GameView)).toEqual([]);
  });

  it('cada vuelta pasa por todas y no repite la que acaba de sonar', () => {
    const tracks = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    for (let i = 0; i < 200; i++) {
      const lap = nextLap(tracks, 'b');
      expect(lap.map(({ id }) => id).sort()).toEqual(['a', 'b', 'c', 'd']);
      expect(lap[0]!.id).not.toBe('b');
    }
  });
});
