import { describe, expect, it } from 'vitest';
import { inPack } from '@hitster/contracts';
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
  it('al aceptar se gasta la ficha y ya no se puede cancelar', () => {
    const s = ready(1991);
    const accept = (n: number): Command => ({ type: 'AcceptChallenge', teamId: `equipo-${n}` });
    const poor = structuredClone(s);
    poor.teams[1]!.tokens = 1; // Es su última ficha y aun así puede elegir hueco.
    const accepted = run(poor, place(s, 1), accept(2));
    expect(toView(accepted).round).toMatchObject({ accepted: 'equipo-2', pendingRivals: ['equipo-2', 'equipo-3'] });
    expect(toView(accepted).teams[1]!.tokens).toBe(0);
    expect(code(() => run(accepted, pass(2)))).toBe('not_allowed');
    expect(code(() => run(accepted, { type: 'PassChallenge', teamId: 'equipo-2', forfeit: true }))).toBe('not_allowed');
    expect(code(() => run(accepted, accept(3)))).toBe('not_allowed');
    expect(code(() => run(accepted, challenge(3, gap(s, 2))))).toBe('not_allowed');
    // Elegir el hueco no vuelve a cobrar.
    const done = toView(run(accepted, accept(2), challenge(2, gap(s, 2)), pass(3), { type: 'Reveal' }));
    expect(done.teams[1]!.tokens).toBe(0);
    expect(done.round!.result!.movements.filter((m) => m.reason === 'challenge')).toHaveLength(1);
    // Con contador, si se acaba el tiempo pierde la ficha y se sigue.
    const timed = structuredClone(accepted);
    timed.config.turnSeconds = 30;
    const late = toView(run(timed, { type: 'PassChallenge', teamId: 'equipo-2', forfeit: true }));
    expect([late.teams[1]!.tokens, late.round!.accepted, late.round!.pendingRivals]).toEqual([0, null, ['equipo-3']]);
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

describe('canciones según lo conocidas que son', () => {
  const teams = [{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }];
  it('solo reparte las del tramo elegido', () => {
    const game = run(createState({ mode: 'intro', teams, fame: { from: 7, to: 10 } }, { id: 'p', seed: 3 }), { type: 'StartGame' });
    const dealt = [...game.deck, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    const inside = demoSongs.filter((song) => song.fame >= 7).map((song) => song.id);
    expect(dealt.sort()).toEqual([...inside].sort());
    expect(toView(game).catalogFamilies).toBe(inside.length);
  });

  it('avisa si el tramo no da para una partida', () => {
    expect(() => createState({ mode: 'intro', teams, fame: { from: 10, to: 10 } }, { id: 'p', seed: 3 })).toThrow(RuleError);
  });
});

describe('paquetes de canciones', () => {
  const teams = [{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }];
  it('reparte solo las del paquete, igual que la API', () => {
    const game = run(createState({ mode: 'intro', teams, pack: 'verbena' }, { id: 'p', seed: 3 }), { type: 'StartGame' });
    const dealt = [...game.deck, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    const inside = demoSongs.filter((song) => inPack(song, 'verbena')).map((song) => song.id);
    expect(dealt.sort()).toEqual([...inside].sort());
    expect(toView(game).catalogFamilies).toBe(inside.length);
    expect(toView(game).config.pack).toBe('verbena');
  });

  it('no empieza con un paquete vacío', () => {
    expect(() => createState({ mode: 'intro', teams, pack: 'navidad' }, { id: 'p', seed: 3 })).toThrow(/solo hay 0 canciones/);
  });
});

describe('ajustes de la mesa', () => {
  const custom = (extra: object) => run(createState({
    mode: 'intro', teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1 }], ...extra,
  }, { id: 'p', seed: 1 }), { type: 'StartGame' });
  const playing: Command[] = [
    { type: 'StartTurn' },
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
  ];

  it('reparte las cartas de salida ordenadas y gana al llegar a la meta elegida', () => {
    const game = custom({ targetCards: 4, startingCards: 3 });
    for (const team of toView(game).teams) {
      const years = team.cards.map((card) => card.year);
      expect(years).toHaveLength(3);
      expect(years).toEqual([...years].sort((a, b) => a - b));
    }
    const done = toView(run(game, { type: 'BuyCard', teamId: 'equipo-1' }));
    expect(done.outcome).toEqual({ kind: 'winner', teamId: 'equipo-1', via: 'purchase' });
  });

  it('no admite salir con las cartas de ganar', () => {
    expect(() => custom({ targetCards: 3, startingCards: 3 })).toThrow('menos que las de ganar');
  });

  it('al comprar la canción que suena, el equipo del turno se la queda y se revela', () => {
    const between = custom({ purchaseTiming: 'during_song' });
    const active = between.teams[between.turn]!.id;
    const rival = between.teams.find((team) => team.id !== active)!.id;
    const buy: Command = { type: 'BuyCard', teamId: active };
    expect(() => run(between, buy)).toThrow('ya no toca');
    expect(() => run(between, { type: 'StartTurn' }, buy)).toThrow('Escuchad la canción');
    const open = run(between, ...playing);
    expect(() => run(open, { type: 'BuyCard', teamId: rival })).toThrow('Solo puede comprarla');
    // Sin saldo no se compra.
    const poor = { ...open, teams: open.teams.map((team) => ({ ...team, tokens: 1 })) };
    expect(() => run(poor, buy)).toThrow('fichas suficientes');

    // El final del fragmento puede llegar tarde y no estorba.
    const bought = run(open, buy, { type: 'ReportPlayback', clip: 'main', event: 'completed' });
    const { phase, round, teams } = toView(bought);
    const buyer = teams.find((team) => team.id === active)!;
    expect(phase).toBe('result');
    expect(round!.result).toMatchObject({ purchased: true, awardedTo: active, card: { id: open.round!.songId } });
    expect(buyer.tokens).toBe(0);
    const years = buyer.cards.map((card) => card.year);
    expect(years).toHaveLength(2);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(() => run(bought, { type: 'AwardSpokenAnswer' })).toThrow('no da ficha');
    expect(run(bought, { type: 'Continue' }).turn).not.toBe(between.turn);
  });

  it('gana si la canción comprada completa la meta', () => {
    const game = custom({ targetCards: 3, startingCards: 2, purchaseTiming: 'during_song' });
    const active = game.teams[game.turn]!.id;
    const done = toView(run(game, ...playing, { type: 'BuyCard', teamId: active }));
    expect(done.outcome).toEqual({ kind: 'winner', teamId: active, via: 'purchase' });
    expect(done.round!.result!.purchased).toBe(true);
  });
});

describe('contador de tiempo', () => {
  const timed = (turnSeconds?: number) => run(createState(
    { mode: 'intro', ...(turnSeconds ? { turnSeconds } : {}), teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1 }] },
    { id: 'game', seed: 782 },
  ), { type: 'StartGame' }, { type: 'StartTurn' });
  const heard: Command[] = [
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
    { type: 'ReportPlayback', clip: 'main', event: 'completed' },
  ];

  it('sin colocar la carta se pierde el turno, se ve la canción y nadie se la lleva', () => {
    const game = run(timed(30), ...heard);
    const roundId = game.round!.id;
    const out = run(game, { type: 'TimeOut', roundId });
    const shown = toView(out);
    expect(shown.config.turnSeconds).toBe(30);
    expect(shown.phase).toBe('result');
    expect(shown.round!.result).toMatchObject({ timedOut: true, awardedTo: null, placementCorrect: false, challenges: [] });
    expect(shown.round!.result!.validGaps.length).toBeGreaterThan(0);
    expect(shown.teams.every((team) => team.cards.length === 1 && team.tokens === 2)).toBe(true);
    expect(shown.teams[out.turn]!.stats).toEqual({ turns: 1, spent: 0 });
    expect(() => run(out, { type: 'AwardSpokenAnswer' })).toThrow('no hay ficha');
    expect(run(out, { type: 'Continue' }).turn).not.toBe(out.turn);
  });

  it('no vale sin contador, antes de oír la canción ni con el tiempo de otro turno', () => {
    const free = run(timed(), ...heard);
    expect(toView(free).config.turnSeconds).toBeNull();
    expect(() => run(free, { type: 'TimeOut', roundId: free.round!.id })).toThrow('sin contador');
    const early = timed(30);
    expect(() => run(early, { type: 'TimeOut', roundId: early.round!.id })).toThrow();
    expect(() => run(run(early, ...heard), { type: 'TimeOut', roundId: 'otra' })).toThrow('turno anterior');
  });

  it('apunta las fichas gastadas y descuenta la pista que falla', () => {
    const paid = run(timed(30), ...heard, { type: 'UnlockHint' });
    const spent = (state: typeof paid) => toView(state).teams[paid.turn]!.stats!.spent;
    expect(spent(paid)).toBe(1);
    expect(spent(run(paid, { type: 'ReportHintFailure', reason: 'prueba' }))).toBe(0);
  });

  it('al aceptar la última carta se pasa al final sin tocar el resultado', () => {
    const game = run(timed(30), ...heard);
    const done = { ...run(game, { type: 'TimeOut', roundId: game.round!.id }), phase: 'finished' as const, outcome: { kind: 'winner' as const, teamId: game.teams[0]!.id, via: 'placement' as const } };
    const final = toView(run(done, { type: 'Continue' }));
    expect(final).toMatchObject({ phase: 'finished', round: null, outcome: done.outcome });
    expect(() => run(run(done, { type: 'Continue' }), { type: 'Continue' })).toThrow();
  });
});

describe('ventaja y pista del año', () => {
  const table = (extra: object, headStart?: number) => run(createState(
    { mode: 'iconic', ...extra, teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1, ...(headStart ? { headStart } : {}) }] },
    { id: 'game', seed: 782 },
  ), { type: 'StartGame' });
  const heard: Command[] = [
    { type: 'StartTurn' },
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
    { type: 'ReportPlayback', clip: 'main', event: 'completed' },
  ];

  it('reparte de más solo al equipo con ventaja, en orden y sin repetir cartas', () => {
    const { teams } = toView(table({ startingCards: 2 }, 3));
    expect(teams.map((team) => team.cards.length)).toEqual([2, 5]);
    expect(teams.map((team) => team.headStart)).toEqual([undefined, 3]);
    const years = teams[1]!.cards.map((card) => card.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(new Set(teams.flatMap((team) => team.cards.map((card) => card.id))).size).toBe(7);
  });

  it('la ventaja no puede dar la partida ganada', () => {
    expect(() => table({ targetCards: 4, startingCards: 1 }, 3)).toThrow('ya tendría las cartas');
    expect(toView(table({ targetCards: 4, startingCards: 1 }, 2)).phase).toBe('between_turns');
  });

  it('la pista cuesta una ficha, sale una vez por turno y se va con él', () => {
    const game = run(table({ clues: true }), ...heard);
    expect(toView(game).round!.clue).toBeNull();
    const paid = run(game, { type: 'UnlockClue' });
    const { round, teams } = toView(paid);
    expect(round!.clue).toBeTruthy();
    expect(teams[paid.turn]!.tokens).toBe(1);
    expect(teams[paid.turn]!.stats!.spent).toBe(1);
    expect(round!.clue).toBe(toView(run(paid, { type: 'UnlockClue' })).round!.clue);
    expect(toView(run(paid, { type: 'UnlockClue' })).teams[paid.turn]!.tokens).toBe(1);
    expect(paid.usedClues).toHaveLength(1);
  });

  it('no hay pista si no se ha elegido, sin oír la canción o sin fichas', () => {
    expect(() => run(table({}), ...heard, { type: 'UnlockClue' })).toThrow('sin pistas');
    expect(() => run(table({ clues: true }), { type: 'StartTurn' }, { type: 'UnlockClue' })).toThrow('ya no toca');
    const game = run(table({ clues: true }), ...heard);
    const poor = { ...game, teams: game.teams.map((team) => ({ ...team, tokens: 0 })) };
    expect(() => run(poor, { type: 'UnlockClue' })).toThrow('fichas suficientes');
  });
});
