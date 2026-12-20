import { describe, expect, it } from 'vitest';
import type { AudioMode, Command } from '@hitster/contracts';
import { demoSongs } from '../../../fixtures/songs.ts';
import { buildDeck, draw } from './deck.ts';
import { apply, createState, newlyExposed, resolveClip, toView, type GameState } from './engine.ts';
import { catalogWarningSize } from './catalog.ts';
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

  it('una respuesta a medias no suma ficha y el saldo no pasa de cinco', () => {
    const ready = run(start(), { type: 'StartTurn' }, ...hear);
    const half = run(ready, {
      type: 'SubmitPlacement',
      gap: { leftCardId: null, rightCardId: view(ready).teams[ready.turn]!.cards[0]!.id },
      answer: { artist: catalog.get(ready.round!.songId)!.artist, title: '' },
    });
    const rival = view(half).round!.pendingRivals[0]!;
    const revealed = run(half, { type: 'PassChallenge', teamId: rival }, { type: 'Reveal' });
    expect(revealed.teams[revealed.turn]!.tokens).toBe(2);

    const capped = run(start(), { type: 'StartTurn' }, ...hear);
    capped.teams[capped.turn]!.tokens = 5;
    const song = catalog.get(capped.round!.songId)!;
    const placed = run(capped, {
      type: 'SubmitPlacement',
      gap: { leftCardId: null, rightCardId: view(capped).teams[capped.turn]!.cards[0]!.id },
      answer: { artist: song.artist, title: song.title },
    });
    const other = view(placed).round!.pendingRivals[0]!;
    const full = run(placed, { type: 'PassChallenge', teamId: other }, { type: 'Reveal' });
    expect(full.teams[full.turn]!.tokens).toBe(5);
    expect(view(full).round!.result!.answer).toMatchObject({ tokenAwarded: false, atTokenCap: true });
  });

  it('la ficha dicha en voz alta se suma una sola vez y respeta el máximo', () => {
    const ready = run(start(), { type: 'StartTurn' }, ...hear);
    const placed = run(ready, {
      type: 'SubmitPlacement',
      gap: { leftCardId: null, rightCardId: view(ready).teams[ready.turn]!.cards[0]!.id },
      answer: blank,
    });
    const rival = view(placed).round!.pendingRivals[0]!;
    const revealed = run(placed, { type: 'PassChallenge', teamId: rival }, { type: 'Reveal' });
    expect(revealed.teams[revealed.turn]!.tokens).toBe(2);
    const awarded = run(revealed, { type: 'AwardSpokenAnswer' }, { type: 'AwardSpokenAnswer' });
    expect(awarded.teams[awarded.turn]!.tokens).toBe(3);
    expect(view(awarded).round!.result!.answer.tokenAwarded).toBe(true);
    expect(awarded.tokenMovements.filter((entry) => entry.reason === 'answer')).toHaveLength(1);

    const capped = structuredClone(revealed);
    capped.teams[capped.turn]!.tokens = 5;
    const full = run(capped, { type: 'AwardSpokenAnswer' });
    expect(full.teams[full.turn]!.tokens).toBe(5);
    expect(view(full).round!.result!.answer.atTokenCap).toBe(true);
  });

  it('rechaza un desafío duplicado, a destiempo o sin saldo y no cobra el pase', () => {
    const ready = run(start(3), { type: 'StartTurn' }, ...hear);
    ready.teams[ready.turn]!.cards.push({ songId: ready.deck.ids[0]!, source: 'purchase' });
    ready.teams[ready.turn]!.cards.sort((a, b) => catalog.get(a.songId)!.year - catalog.get(b.songId)!.year);
    const line = view(ready).teams[ready.turn]!.cards;
    const challenged = run(ready, {
      type: 'SubmitPlacement',
      gap: { leftCardId: line[1]!.id, rightCardId: null },
      answer: blank,
    });
    const [first, second] = view(challenged).round!.pendingRivals;
    const once = run(challenged, {
      type: 'Challenge',
      teamId: first!,
      gap: { leftCardId: null, rightCardId: line[0]!.id },
    });
    expect(once.teams.find((team) => team.id === first)!.tokens).toBe(1);
    expect(() => run(once, {
      type: 'Challenge',
      teamId: first!,
      gap: { leftCardId: line[0]!.id, rightCardId: null },
    })).toThrow('ya está tomada');
    expect(() => run(once, {
      type: 'Challenge',
      teamId: second!,
      gap: { leftCardId: null, rightCardId: line[0]!.id },
    })).toThrow('hueco ya está');

    const passed = run(challenged, { type: 'PassChallenge', teamId: first! });
    expect(passed.teams.find((team) => team.id === first)!.tokens).toBe(2);

    const poor = structuredClone(challenged);
    poor.teams.find((team) => team.id === first)!.tokens = 0;
    expect(() => run(poor, {
      type: 'Challenge',
      teamId: first!,
      gap: { leftCardId: null, rightCardId: line[0]!.id },
    })).toThrow('fichas suficientes');

    const revealed = run(once, { type: 'PassChallenge', teamId: second! }, { type: 'Reveal' });
    expect(() => run(revealed, {
      type: 'Challenge',
      teamId: second!,
      gap: { leftCardId: line[0]!.id, rightCardId: null },
    })).toThrow('ya no toca');
  });

  it('si el activo falla y un rival acierta, la carta y la victoria pueden ir al desafiante', () => {
    const game = run(start(3), { type: 'StartTurn' }, ...hear);
    const active = game.teams[game.turn]!;
    active.cards = [
      { songId: atYear(1971), source: 'initial' },
      { songId: atYear(1984), source: 'purchase' },
    ];
    game.round!.songId = atYear(2000);
    const rival = game.teams.find((team) => team !== active)!;
    rival.cards = Array.from({ length: 9 }, (_, i) => ({
      songId: demoSongs[10 + i]!.id,
      source: 'placement' as const,
    }));
    const placed = run(game, {
      type: 'SubmitPlacement',
      gap: { leftCardId: null, rightCardId: active.cards[0]!.songId },
      answer: blank,
    });
    const others = view(placed).round!.pendingRivals;
    const done = run(placed,
      { type: 'Challenge', teamId: rival.id, gap: { leftCardId: active.cards[1]!.songId, rightCardId: null } },
      { type: 'PassChallenge', teamId: others.find((id) => id !== rival.id)! },
      { type: 'Reveal' },
    );
    expect(view(done).round!.result).toMatchObject({ placementCorrect: false, awardedTo: rival.id });
    expect(done.teams.find((team) => team.id === rival.id)!.cards).toHaveLength(10);
    expect(done.outcome).toEqual({ kind: 'winner', teamId: rival.id, via: 'challenge' });
  });

  it('conserva el desafío a medias y oculta la canción hasta revelar', () => {
    const ready = run(start(3), { type: 'StartTurn' }, ...hear);
    const song = catalog.get(ready.round!.songId)!;
    const hidden = JSON.stringify(view(ready));
    expect(hidden).not.toContain(song.title);
    expect(hidden).not.toContain(song.artist);
    expect(hidden).not.toContain(ready.round!.songId);

    const line = view(ready).teams[ready.turn]!.cards;
    const challenged = run(ready, {
      type: 'SubmitPlacement',
      gap: { leftCardId: line[0]!.id, rightCardId: null },
      answer: blank,
    });
    const rival = view(challenged).round!.pendingRivals[0]!;
    const mid = run(challenged, {
      type: 'Challenge',
      teamId: rival,
      gap: { leftCardId: null, rightCardId: line[0]!.id },
    });
    const restored = structuredClone(mid);
    expect(view(restored).round!.pendingRivals).toEqual(view(mid).round!.pendingRivals);
    expect(restored.teams.find((team) => team.id === rival)!.tokens).toBe(1);
    expect(view(restored).round!.challenges).toHaveLength(1);
    expect(JSON.stringify(view(restored))).not.toContain(song.title);
  });

  it('la pista extra solo se cobra tras oír el corte inicial', () => {
    const listening = run(start(), { type: 'StartTurn' });
    expect(() => run(listening, { type: 'UnlockHint' })).toThrow('ya no toca');
    const placing = run(listening, ...hear);
    expect(run(placing, { type: 'UnlockHint' }).teams[placing.turn]!.tokens).toBe(1);
  });

  it('rechaza comprar sin fichas, sin cartas o fuera de la ventana', () => {
    const game = start();
    const team = game.teams[0]!;
    team.tokens = 1;
    expect(() => run(game, { type: 'BuyCard', teamId: team.id })).toThrow('fichas suficientes');
    expect(game.teams[0]!.tokens).toBe(1);

    const empty = start();
    empty.deck.ids = [];
    empty.deck.freshCount = 0;
    expect(() => run(empty, { type: 'BuyCard', teamId: empty.teams[0]!.id })).toThrow('No quedan cartas');

    const turn = run(start(), { type: 'StartTurn' });
    expect(() => run(turn, { type: 'BuyCard', teamId: turn.teams[0]!.id })).toThrow('ya no toca');
  });

  it('avisa con el margen del plan y cuenta las familias elegibles', () => {
    expect(catalogWarningSize(2)).toBe(29);
    expect(catalogWarningSize(8)).toBe(35);
    expect(view(start()).catalogFamilies).toBe(demoSongs.length);
    expect(view(start()).teams[0]!.cards[0]!.cover).toBe(`/caratulas/${view(start()).teams[0]!.cards[0]!.id}.svg`);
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

  it('expone el reparto, la compra y el primer clip, no la repetición ni la pista', () => {
    const setup = createState({
      mode: 'intro', teams: [{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }],
    }, { id: 'game', seed: 782, songs: demoSongs });
    const dealt = run(setup, { type: 'StartGame' });
    expect(newlyExposed(setup, dealt, catalog)).toHaveLength(2);

    const bought = run(dealt, { type: 'BuyCard', teamId: dealt.teams[0]!.id });
    expect(newlyExposed(dealt, bought, catalog)).toEqual([catalog.get(bought.lastPurchase!.songId)!.familyId]);

    const fresh = run(dealt, { type: 'StartTurn' });
    expect(newlyExposed(dealt, fresh, catalog)).toEqual([]);

    const replaced = run(fresh, { type: 'ReplaceCard', reason: 'medio' });
    expect(newlyExposed(fresh, replaced, catalog)).toEqual([]);

    const started = run(replaced, { type: 'ReportPlayback', clip: 'main', event: 'started' });
    expect(newlyExposed(replaced, started, catalog)).toEqual([catalog.get(started.round!.songId)!.familyId]);

    const heard = run(started, { type: 'ReportPlayback', clip: 'main', event: 'completed' });
    expect(newlyExposed(started, heard, catalog)).toEqual([]);
    const replay = run(heard, { type: 'ReportPlayback', clip: 'main', event: 'started' });
    expect(newlyExposed(heard, replay, catalog)).toEqual([]);
    const hint = run(heard, { type: 'UnlockHint' });
    expect(newlyExposed(heard, hint, catalog)).toEqual([]);
  });
});
