import { describe, expect, it } from 'vitest';
import type { AudioMode, Command } from '../contrato/tipos';
import { demoSongs } from './catalogo';
import { apply, createState, RuleError, toView, type SimState } from './motor';

/** Una canción distinta de cada año pedido, en ese orden. */
const ids = (years: number[]) => {
  const used: string[] = [];
  for (const year of years) {
    const song = demoSongs.find((s) => s.year === year && !used.includes(s.id));
    if (!song) throw new Error(`Sin canción libre de ${year}`);
    used.push(song.id);
  }
  return used;
};
const run = (state: SimState, ...commands: Command[]) => commands.reduce(apply, state);
/** Partida con el mazo fijado: primero las cartas iniciales y luego las siguientes. */
const start = (teams: number, years: number[], mode: AudioMode = 'intro') =>
  run(
    createState(
      { mode, teams: Array.from({ length: teams }, (_, i) => ({ name: `Equipo ${i + 1}`, badge: i })) },
      { id: 'p', seed: 1, script: ids(years) },
    ),
    { type: 'StartGame' },
  );
const listen: Command[] = [
  { type: 'StartTurn' },
  { type: 'ReportPlayback', clip: 'main', event: 'started' },
  { type: 'ReportPlayback', clip: 'main', event: 'completed' },
];
const blank = { artist: '', title: '' };
/** Hueco por posición en la línea del equipo activo. */
const gap = (state: SimState, i: number) => {
  const cards = toView(state).teams[state.turn]!.cards;
  return { leftCardId: cards[i - 1]?.id ?? null, rightCardId: cards[i]?.id ?? null };
};
const place = (state: SimState, i: number, answer = blank): Command => ({
  type: 'SubmitPlacement',
  gap: gap(state, i),
  answer,
});
const pass = (n: number): Command => ({ type: 'PassChallenge', teamId: `equipo-${n}` });
const challenge = (n: number, at: ReturnType<typeof gap>): Command => ({ type: 'Challenge', teamId: `equipo-${n}`, gap: at });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof RuleError ? error.code : error;
  }
  return 'sin error';
};

describe('preparación', () => {
  it.each([2, 8])('reparte 2 fichas y una carta distinta a %i equipos', (n) => {
    const view = toView(start(n, []));
    expect(view.teams).toHaveLength(n);
    expect(view.teams.every((t) => t.tokens === 2 && t.cards.length === 1)).toBe(true);
    expect(new Set(view.teams.map((t) => t.cards[0]!.id)).size).toBe(n);
  });
  it('no empieza con un solo equipo', () => {
    expect(code(() => start(1, []))).toBe('invalid_setup');
  });
});

describe('colocación', () => {
  it('acepta los dos lados de una carta del mismo año', () => {
    for (const side of [0, 1]) {
      const s = run(start(2, [1958, 2000, 1958]), ...listen);
      const { result } = toView(run(s, place(s, side), pass(2), { type: 'Reveal' })).round!;
      expect(result!.placementCorrect).toBe(true);
      expect(result!.validGaps).toHaveLength(2);
    }
  });
  it('la vista pública no revela la canción antes de tiempo', () => {
    const s = run(start(2, [1958, 2000, 1988]), ...listen);
    const song = demoSongs.find((x) => x.id === s.round!.songId)!;
    const text = JSON.stringify(toView(run(s, place(s, 1))));
    for (const secret of [song.id, song.title, song.artist]) expect(text).not.toContain(secret);
  });
});

describe('desafíos', () => {
  // El activo tiene 1984 y compra 2000, así que su línea ofrece tres huecos.
  const ready = (hidden: number) =>
    run(start(3, [1984, 1971, 1966, 2000, hidden]), { type: 'BuyCard', teamId: 'equipo-1' }, ...listen);

  it('si el activo acierta se queda la carta y el desafío se cobra', () => {
    const s = ready(1991);
    const done = toView(run(s, place(s, 1), challenge(2, gap(s, 2)), pass(3), { type: 'Reveal' }));
    expect(done.round!.result!.awardedTo).toBe('equipo-1');
    expect(done.teams[1]!.tokens).toBe(1);
    expect(done.teams[0]!.cards.map((c) => c.year)).toEqual([1984, 1991, 2000]);
  });
  it('si aciertan dos rivales gana el primero que confirmó', () => {
    // Otra canción de 1984 cabe a los dos lados de la que ya está en la línea.
    const s = ready(1984);
    const done = toView(run(s, place(s, 2), challenge(3, gap(s, 1)), challenge(2, gap(s, 0)), { type: 'Reveal' }));
    expect(done.round!.result!.challenges.map((c) => [c.teamId, c.correct, c.won])).toEqual([
      ['equipo-3', true, true],
      ['equipo-2', true, false],
    ]);
    expect(done.teams.map((t) => t.tokens)).toEqual([0, 1, 1]);
    expect(done.teams[2]!.cards.map((c) => c.year)).toEqual([1966, 1984]);
    expect(done.teams[1]!.cards).toHaveLength(1);
  });
  it('rechaza hueco ocupado, segundo intento y revelar antes de tiempo sin cobrar', () => {
    const s = ready(1991);
    const open = run(s, place(s, 1));
    expect(code(() => run(open, challenge(2, gap(s, 1))))).toBe('gap_taken');
    expect(code(() => run(open, { type: 'Reveal' }))).toBe('not_allowed');
    const once = run(open, challenge(2, gap(s, 0)));
    expect(code(() => run(once, challenge(2, gap(s, 2))))).toBe('already_decided');
    expect(once.teams[1]!.tokens).toBe(1);
  });
  it('con una sola carta en la línea solo cabe un desafío', () => {
    const s = run(start(3, [1984, 1971, 1966, 1991]), ...listen);
    const open = run(s, place(s, 1), challenge(2, gap(s, 0)));
    expect(toView(open).round!.pendingRivals).toEqual([]);
    expect(toView(run(open, { type: 'Reveal' })).phase).toBe('result');
  });
});

describe('fichas', () => {
  it('acertar artista y título suma una aunque falle la posición', () => {
    const s = run(start(2, [1984, 1971, 1991]), ...listen);
    const answer = { artist: 'los INQUILINOS', title: 'km. cero y medio' };
    const done = toView(run(s, place(s, 0, answer), pass(2), { type: 'Reveal' }));
    expect(done.round!.result!.awardedTo).toBeNull();
    expect(done.teams[0]!.tokens).toBe(3);
  });
  it('la ficha dicha en voz alta se suma al ver la solución, una sola vez', () => {
    const ready = run(start(2, [1984, 1971, 1991]), ...listen);
    const revealed = run(ready, place(ready, 1), pass(2), { type: 'Reveal' });
    expect(toView(revealed).teams[0]!.tokens).toBe(2);
    const awarded = run(revealed, { type: 'AwardSpokenAnswer' }, { type: 'AwardSpokenAnswer' });
    expect(toView(awarded).teams[0]!.tokens).toBe(3);
    expect(toView(awarded).round!.result!.answer.tokenAwarded).toBe(true);
  });
  it('una respuesta a medias no suma', () => {
    const s = run(start(2, [1984, 1971, 1991]), ...listen);
    const half = { artist: 'Los Inquilinos', title: '' };
    expect(toView(run(s, place(s, 1, half), pass(2), { type: 'Reveal' })).teams[0]!.tokens).toBe(2);
  });
  it('permite una compra por ventana y rechaza la segunda sin cargo', () => {
    const s = run(start(2, []), { type: 'BuyCard', teamId: 'equipo-1' });
    expect(s.teams[0]!.tokens).toBe(0);
    expect(s.teams[0]!.cards).toHaveLength(2);
    expect(code(() => run(s, { type: 'BuyCard', teamId: 'equipo-1' }))).toBe('already_purchased');
  });
  it('la pista se cobra una vez y se devuelve una vez si falla', () => {
    const s = run(start(2, []), ...listen, { type: 'UnlockHint' }, { type: 'UnlockHint' });
    expect(s.teams[s.turn]!.tokens).toBe(1);
    const failed = run(s, { type: 'ReportHintFailure', reason: 'x' }, { type: 'ReportHintFailure', reason: 'x' });
    expect(failed.teams[failed.turn]!.tokens).toBe(2);
    expect(toView(failed).round!.hint).toMatchObject({ status: 'failed', refunded: true, ref: null });
  });
  it('en el modo icónico no hay pista', () => {
    const s = run(start(2, [], 'iconic'), ...listen);
    expect(toView(s).round!.hint).toBeNull();
    expect(code(() => run(s, { type: 'UnlockHint' }))).toBe('not_allowed');
  });
});

describe('cierre', () => {
  it('la décima carta gana en el acto, también por compra', () => {
    const s = start(2, []);
    const extra = s.deck.splice(0, 8).map((songId) => ({ songId, source: 'placement' as const }));
    s.teams[1]!.cards.push(...extra);
    const done = toView(run(s, { type: 'BuyCard', teamId: 'equipo-2' }));
    expect(done.phase).toBe('finished');
    expect(done.outcome).toEqual({ kind: 'winner', teamId: 'equipo-2', via: 'purchase' });
  });
  it('sin mazo se cierra sin ganador', () => {
    const done = toView(run({ ...start(2, []), deck: [] }, { type: 'StartTurn' }));
    expect(done.outcome).toEqual({ kind: 'deck_exhausted' });
  });
  it('cambiar de canción mantiene el turno y no repite carta', () => {
    const s = run(start(2, []), { type: 'StartTurn' });
    const next = run(s, { type: 'ReplaceCard', reason: 'x' });
    expect(next.turn).toBe(s.turn);
    expect(next.round!.songId).not.toBe(s.round!.songId);
    expect(next.deck).not.toContain(s.round!.songId);
    expect(toView(next).round!.number).toBe(toView(s).round!.number);
  });
});

describe('géneros de la partida', () => {
  const teams = [{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }];
  it('solo reparte canciones de los géneros marcados', () => {
    const game = run(createState({ mode: 'intro', teams, genres: ['Pop', 'Rock y alternativo'] }, { id: 'p', seed: 3 }), { type: 'StartGame' });
    const dealt = [...game.deck, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    const genreOf = new Map(demoSongs.map((song) => [song.id, song.genre]));
    expect(dealt.every((id) => ['Pop', 'Rock y alternativo'].includes(genreOf.get(id)!))).toBe(true);
    expect(toView(game).catalogFamilies).toBe(demoSongs.filter((s) => s.genre === 'Pop' || s.genre === 'Rock y alternativo').length);
  });

  it('avisa si los géneros no dan para una partida', () => {
    expect(() => createState({ mode: 'intro', teams, genres: ['Hip-hop, rap y trap'] }, { id: 'p', seed: 3 })).toThrow(RuleError);
  });
});
