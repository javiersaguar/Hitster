import { describe, expect, it } from 'vitest';
import type { AudioMode, Command } from '@hitster/contracts';
import { demoSongs } from '../../../fixtures/songs.ts';
import { buildDeck, draw } from './deck.ts';
import { apply, createState, resolveClip, toView, type GameState } from './engine.ts';
import { gapsOf } from './gaps.ts';

const catalog = new Map(demoSongs.map((song) => [song.id, song]));
const run = (state: GameState, ...commands: Command[]) =>
  commands.reduce((game, command) => apply(game, command, catalog), state);
const view = (state: GameState) => toView(state, catalog);
const blank = { artist: '', title: '' };
const atYear = (year: number, offset = 0) => demoSongs.filter((song) => song.year === year)[offset]!.id;

const start = (teams = 2, mode: AudioMode = 'intro') => run(createState({
  mode, teams: Array.from({ length: teams }, (_, i) => ({ name: `Equipo ${i + 1}`, badge: i })),
}, { id: 'game', seed: 782, songs: demoSongs }), { type: 'StartGame' });

const hear: Command[] = [
  { type: 'ReportPlayback', clip: 'main', event: 'started' },
  { type: 'ReportPlayback', clip: 'main', event: 'completed' },
];

describe('motor de partida', () => {
  it.each([2, 8])('reparte dos fichas y una carta distinta a %i equipos', (n) => {
    const { teams } = view(start(n));
    expect(teams).toHaveLength(n);
    expect(teams.every((team) => team.tokens === 2 && team.cards.length === 1)).toBe(true);
    expect(new Set(teams.map((team) => team.cards[0]!.id)).size).toBe(n);
    expect(() => start(1)).toThrow('al menos dos equipos');
  });

  it('resuelve una partida hasta acumular diez cartas y conserva la última revelación', () => {
    let game = start();
    for (let turn = 0; turn < 30 && game.phase !== 'finished'; turn++) {
      game = run(game, { type: 'StartTurn' }, ...hear);
      const active = view(game).teams[game.turn]!;
      const song = catalog.get(game.round!.songId)!;
      const at = active.cards.filter((card) => card.year <= song.year).length;
      const gap = gapsOf(active.cards)[at]!;
      game = run(game, { type: 'SubmitPlacement', gap, answer: blank });
      const rival = view(game).round!.pendingRivals[0];
      if (rival) game = run(game, { type: 'PassChallenge', teamId: rival });
      game = run(game, { type: 'Reveal' });
      if (game.phase === 'result') game = run(game, { type: 'Continue' });
    }
    const final = view(game);
    expect(final.outcome).toMatchObject({ kind: 'winner', via: 'placement' });
    expect(final.teams.some((team) => team.cards.length === 10)).toBe(true);
    expect(final.round?.result?.placementCorrect).toBe(true);
  });

  it('desempata desafíos en orden, admite el mismo año a ambos lados y premia el acierto de artista y título', () => {
    const game = run(start(3), { type: 'StartTurn' }, ...hear);
    const active = game.teams[game.turn]!;
    active.cards = [
      { songId: atYear(1984), source: 'initial' },
      { songId: atYear(2000), source: 'purchase' },
    ];
    game.round!.songId = atYear(1984, 1);
    const rivals = game.teams.filter((team) => team !== active);
    const [before, middle, after] = gapsOf(view(game).teams[game.turn]!.cards);
    const song = catalog.get(game.round!.songId)!;
    let challenged = run(game, {
      type: 'SubmitPlacement', gap: after!,
      answer: { artist: song.artist.toUpperCase(), title: song.title },
    });
    expect(() => run(challenged, { type: 'Challenge', teamId: rivals[0]!.id, gap: after! })).toThrow('hueco ya está');
    expect(() => run(challenged, { type: 'Reveal' })).toThrow('Faltan rivales');
    challenged = run(challenged,
      { type: 'Challenge', teamId: rivals[1]!.id, gap: before! },
      { type: 'Challenge', teamId: rivals[0]!.id, gap: middle! },
      { type: 'Reveal' },
    );
    const result = view(challenged).round!.result!;
    expect(result.awardedTo).toBe(rivals[1]!.id);
    expect(result.validGaps).toEqual([before, middle]);
    expect(result.challenges.map((challenge) => challenge.won)).toEqual([true, false]);
    expect(result.answer).toMatchObject({ tokenAwarded: true });
    expect(challenged.teams[game.turn]!.tokens).toBe(3);
  });

  it('permite comprar una vez por ventana y cierra con la décima carta comprada', () => {
    const game = start();
    const team = game.teams[0]!;
    const extra = game.deck.ids.splice(0, 8);
    game.deck.freshCount -= extra.length;
    team.cards.push(...extra.map((songId) => ({ songId, source: 'placement' as const })));
    team.cards.sort((a, b) => catalog.get(a.songId)!.year - catalog.get(b.songId)!.year);
    const final = view(run(game, { type: 'BuyCard', teamId: team.id }));
    expect(final.outcome).toEqual({ kind: 'winner', teamId: team.id, via: 'purchase' });
    expect(final.teams[0]!.tokens).toBe(0);
    const bought = run(start(), { type: 'BuyCard', teamId: team.id });
    expect(() => run(bought, { type: 'BuyCard', teamId: team.id })).toThrow('Solo se permite una compra');
  });

  it('devuelve una pista fallida una sola vez y conserva la ronda', () => {
    const asked = run(start(), { type: 'StartTurn' }, ...hear, { type: 'UnlockHint' });
    expect(asked.teams[asked.turn]!.tokens).toBe(1);
    const failed = run(asked, { type: 'ReportHintFailure', reason: 'medio' }, { type: 'ReportHintFailure', reason: 'medio' });
    expect(failed.teams[failed.turn]!.tokens).toBe(2);
    expect(view(failed).round?.hint).toMatchObject({ status: 'failed', refunded: true, ref: null });
    expect(failed.tokenMovements.map((entry) => entry.amount)).toEqual([-1, 1]);
  });

  it('reemplaza el corte principal sin reutilizar familia ni revelar sus metadatos', () => {
    const first = run(start(2, 'iconic'), { type: 'StartTurn' });
    const firstRef = view(first).round!.main.ref!;
    expect(resolveClip(first, firstRef)?.kind).toBe('iconic');
    expect(view(first).round?.hint).toBeNull();
    const replacement = run(first, { type: 'ReplaceCard', reason: 'medio' });
    expect(replacement.turn).toBe(first.turn);
    expect(replacement.round?.number).toBe(first.round?.number);
    expect(resolveClip(replacement, firstRef)).toBeUndefined();
    expect(replacement.round?.songId).not.toBe(first.round?.songId);
    expect(JSON.stringify(view(replacement))).not.toContain(replacement.round?.songId);
    expect(() => run(replacement, { type: 'ReportPlayback', clip: 'main', event: 'started', roundId: first.round?.id }))
      .toThrow('turno anterior');
  });
});

describe('sorteo con memoria', () => {
  it('agota primero las familias frescas y descarta versiones repetidas', () => {
    const recent = demoSongs.slice(0, 30).map((song) => song.familyId);
    const alternative = { ...demoSongs[0]!, id: 'reedicion' };
    const pool = new Map(catalog).set(alternative.id, alternative);
    const deck = buildDeck([...demoSongs, alternative], recent, 194);
    const ids = Array.from({ length: demoSongs.length }, () => draw(deck, pool)!);
    const families = ids.map((id) => pool.get(id)!.familyId);
    expect(new Set(families).size).toBe(demoSongs.length);
    expect(families.slice(0, 37).some((id) => recent.includes(id))).toBe(false);
    expect(draw(deck, pool)).toBeUndefined();
  });

  it('la misma semilla y el mismo historial reproducen el sorteo', () => {
    const sample = () => {
      const deck = buildDeck(demoSongs, [], 902);
      return Array.from({ length: 40 }, () => draw(deck, catalog));
    };
    expect(sample()).toEqual(sample());
  });
});
