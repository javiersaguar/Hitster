import { describe, expect, it } from 'vitest';
import { inPack, type AudioMode, type Command } from '@hitster/contracts';
import { demoSongs } from '../../../fixtures/songs.ts';
import { buildDeck, draw } from './deck.ts';
import { apply, createState, newlyExposed, resolveClip, RuleError, toView, type GameState } from './engine.ts';
import { catalogWarningSize, familiesByFame, familiesByGenreYear, familiesByPack, familiesByYear } from './catalog.ts';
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

  it('aceptar el HITSTER gasta la ficha y no se puede cancelar', () => {
    let game = run(start(), { type: 'StartTurn' }, ...hear);
    const line = view(game).teams[game.turn]!.cards;
    const rival = game.teams.find((_, i) => i !== game.turn)!.id;
    const free = { leftCardId: line[0]!.id, rightCardId: null };
    game.teams.find((team) => team.id === rival)!.tokens = 1;
    game = run(game, { type: 'SubmitPlacement', gap: { leftCardId: null, rightCardId: line[0]!.id }, answer: blank }, { type: 'AcceptChallenge', teamId: rival });
    const tokens = (state: GameState) => state.teams.find((team) => team.id === rival)!.tokens;
    expect(tokens(game)).toBe(0);
    expect(view(game).round).toMatchObject({ accepted: rival, pendingRivals: [rival] });
    expect(() => run(game, { type: 'PassChallenge', teamId: rival })).toThrow('no se puede cancelar');
    expect(() => run(game, { type: 'Reveal' })).toThrow('Faltan rivales');
    expect(tokens(run(game, { type: 'Challenge', teamId: rival, gap: free }, { type: 'Reveal' }))).toBe(0);
    game.config.turnSeconds = 30;
    const late = run(game, { type: 'PassChallenge', teamId: rival, forfeit: true });
    expect([tokens(late), view(late).round!.pendingRivals]).toEqual([0, []]);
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

  it('se puede confirmar mientras suena, pero no antes de pulsar el disco', () => {
    const listening = run(start(), { type: 'StartTurn' });
    const gap = gapsOf(view(listening).teams[listening.turn]!.cards)[0]!;
    const placement: Command = { type: 'SubmitPlacement', gap, answer: blank };
    expect(() => run(structuredClone(listening), placement)).toThrow('Escuchad la canción');

    const playing = run(listening, hear[0]!, placement);
    expect(playing.phase).toBe('challenging');
    expect(playing.round!.main.status).toBe('closed');
    // El final de esa escucha llega tarde y no cambia nada.
    const late = run(structuredClone(playing), hear[1]!);
    expect(late.phase).toBe('challenging');
    expect(late.round!.main.status).toBe('closed');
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

describe('años y segundos de la partida', () => {
  const teams = [{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }];
  const ranged = (from: number, to: number, clipSeconds?: number) =>
    createState({ mode: 'intro', teams, years: { from, to }, ...(clipSeconds ? { clipSeconds } : {}) }, { id: 'game', seed: 782, songs: demoSongs });

  it('solo reparte y saca canciones del rango elegido', () => {
    const inside = demoSongs.filter((song) => song.year >= 1980 && song.year <= 1999);
    let game = run(ranged(1980, 1999), { type: 'StartGame' });
    expect(game.deck.ids.length + 2).toBe(inside.length);
    const seen = game.teams.flatMap((team) => team.cards.map((card) => card.songId));
    while (game.phase !== 'finished' && seen.length < 12) {
      game = run(game, { type: 'StartTurn' });
      seen.push(game.round!.songId);
      game = run(game, { type: 'ReplaceCard', reason: 'prueba' });
      seen.push(game.round!.songId);
      game.phase = 'between_turns';
      game.round = null;
    }
    expect(seen.every((id) => { const year = catalog.get(id)!.year; return year >= 1980 && year <= 1999; })).toBe(true);
    expect(view(game).catalogFamilies).toBe(inside.length);
    expect(view(game).config.years).toEqual({ from: 1980, to: 1999 });
  });

  it('rechaza un rango al revés', () => {
    expect(() => ranged(2000, 1990)).toThrow('posterior');
  });

  it('cada corte dura lo elegido y las partidas antiguas siguen en 10 s', () => {
    const game = run(ranged(1950, 2030, 20), { type: 'StartGame' }, { type: 'StartTurn' });
    expect(view(game).round!.main.durationMs).toBe(20_000);
    // Una partida guardada antes de que existieran los años y los segundos.
    const { clipSeconds: _seconds, years: _years, ...config } = game.config;
    const old = { ...structuredClone(game), config } as unknown as GameState;
    expect(view(old).round!.main.durationMs).toBe(10_000);
    expect(view(old).config.years).toBeNull();
  });

  it('la parte icónica que se paga dura lo elegido para ella', () => {
    const game = run(
      createState({ mode: 'intro', teams, clipSeconds: 3, hintSeconds: 25 }, { id: 'game', seed: 782, songs: demoSongs }),
      { type: 'StartGame' }, { type: 'StartTurn' }, ...hear, { type: 'UnlockHint' },
    );
    expect(view(game).round!.main.durationMs).toBe(3_000);
    expect(view(game).round!.hint!.durationMs).toBe(25_000);
    expect(view(game).config).toMatchObject({ clipSeconds: 3, hintSeconds: 25 });
  });

  it('solo reparte y saca canciones de los géneros marcados', () => {
    const genres = ['Pop', 'Rock y alternativo'] as const;
    // Una canción sin género no sale cuando la mesa acota los géneros.
    const songs = demoSongs.map((song, i) => (i === 0 ? { ...song, genre: undefined } : song));
    const inside = songs.filter((song) => song.genre && (genres as readonly string[]).includes(song.genre));
    const game = run(
      createState({ mode: 'intro', teams, genres: [...genres] }, { id: 'game', seed: 782, songs }),
      { type: 'StartGame' },
    );
    const dealt = [...game.deck.ids, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    expect(dealt.sort()).toEqual(inside.map((song) => song.id).sort());
    expect(view(game).config.genres).toEqual([...genres]);
    expect(view(game).catalogFamilies).toBe(inside.length);
    expect(createState({ mode: 'intro', teams }, { id: 'game', seed: 782, songs }).deck.ids).toHaveLength(songs.length);
  });

  it('solo reparte y saca canciones del tramo de conocidas elegido', () => {
    // Una canción sin índice no sale cuando la mesa lo acota.
    const songs = demoSongs.map((song, i) => (i === 0 ? { ...song, fame: undefined } : song));
    const inside = songs.filter((song) => song.fame !== undefined && song.fame >= 6 && song.fame <= 9);
    const game = run(
      createState({ mode: 'intro', teams, fame: { from: 6, to: 9 } }, { id: 'game', seed: 782, songs }),
      { type: 'StartGame' },
    );
    const dealt = [...game.deck.ids, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    expect(dealt.sort()).toEqual(inside.map((song) => song.id).sort());
    expect(view(game).config.fame).toEqual({ from: 6, to: 9 });
    expect(view(game).catalogFamilies).toBe(inside.length);
    const counted = Object.values(familiesByFame(songs)).flatMap((genres) => Object.values(genres).flatMap((row) => Object.values(row)));
    expect(counted.reduce((a, b) => a + b, 0)).toBe(songs.length - 1);
    expect(() => createState({ mode: 'intro', teams, fame: { from: 7, to: 3 } }, { id: 'game', seed: 1, songs })).toThrow(RuleError);
  });

  it('solo reparte y saca canciones del paquete, y los demás filtros acotan dentro', () => {
    const inside = demoSongs.filter((song) => inPack(song, 'espanol'));
    const game = run(createState({ mode: 'intro', teams, pack: 'espanol' }, { id: 'game', seed: 782, songs: demoSongs }), { type: 'StartGame' });
    const dealt = [...game.deck.ids, ...game.teams.flatMap((team) => team.cards.map((card) => card.songId))];
    expect(dealt.sort()).toEqual(inside.map((song) => song.id).sort());
    expect(view(game).config.pack).toBe('espanol');
    expect(view(game).catalogFamilies).toBe(inside.length);
    expect(familiesByPack(demoSongs).espanol).toBe(inside.length);

    const years = { from: 1950, to: 1989 };
    const old = createState({ mode: 'intro', teams, pack: 'espanol', years }, { id: 'game', seed: 782, songs: demoSongs });
    expect([...old.deck.ids].sort()).toEqual(inside.filter((song) => song.year <= 1989).map((song) => song.id).sort());
    expect(createState({ mode: 'intro', teams }, { id: 'game', seed: 1, songs: demoSongs }).config.pack).toBeNull();
  });

  it('cuenta las familias de cada año', () => {
    const byYear = familiesByYear(demoSongs);
    expect(Object.values(byYear).reduce((a, b) => a + b, 0)).toBe(new Set(demoSongs.map((s) => s.familyId)).size);
    const byGenre = familiesByGenreYear(demoSongs);
    expect(Object.values(byGenre).flatMap((row) => Object.values(row)).reduce((a, b) => a + b, 0)).toBe(demoSongs.length);
    expect(byGenre.Pop![1961]).toBe(1);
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

describe('ajustes de la mesa', () => {
  const custom = (extra: object) => run(createState({
    mode: 'intro', teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1 }], ...extra,
  }, { id: 'game', seed: 782, songs: demoSongs }), { type: 'StartGame' });
  const playing: Command[] = [
    { type: 'StartTurn' },
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
  ];

  it('reparte las cartas de salida ordenadas y gana al llegar a la meta elegida', () => {
    const game = custom({ targetCards: 4, startingCards: 3 });
    for (const team of view(game).teams) {
      const years = team.cards.map((card) => card.year);
      expect(years).toHaveLength(3);
      expect(years).toEqual([...years].sort((a, b) => a - b));
    }
    const done = view(run(game, { type: 'BuyCard', teamId: 'equipo-1' }));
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
    const { phase, round, teams } = view(bought);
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
    const done = view(run(game, ...playing, { type: 'BuyCard', teamId: active }));
    expect(done.outcome).toEqual({ kind: 'winner', teamId: active, via: 'purchase' });
    expect(done.round!.result!.purchased).toBe(true);
  });
});

describe('contador de tiempo', () => {
  const timed = (turnSeconds?: number) => run(createState(
    { mode: 'intro', ...(turnSeconds ? { turnSeconds } : {}), teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1 }] },
    { id: 'game', seed: 782, songs: demoSongs },
  ), { type: 'StartGame' }, { type: 'StartTurn' });
  const heard: Command[] = [
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
    { type: 'ReportPlayback', clip: 'main', event: 'completed' },
  ];

  it('sin colocar la carta se pierde el turno, se ve la canción y nadie se la lleva', () => {
    const game = run(timed(30), ...heard);
    const roundId = game.round!.id;
    const out = run(game, { type: 'TimeOut', roundId });
    const shown = view(out);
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
    expect(view(free).config.turnSeconds).toBeNull();
    expect(() => run(free, { type: 'TimeOut', roundId: free.round!.id })).toThrow('sin contador');
    const early = timed(30);
    expect(() => run(early, { type: 'TimeOut', roundId: early.round!.id })).toThrow();
    expect(() => run(run(early, ...heard), { type: 'TimeOut', roundId: 'otra' })).toThrow('turno anterior');
  });

  it('apunta las fichas gastadas y descuenta la pista que falla', () => {
    const paid = run(timed(30), ...heard, { type: 'UnlockHint' });
    const spent = (state: typeof paid) => view(state).teams[paid.turn]!.stats!.spent;
    expect(spent(paid)).toBe(1);
    expect(spent(run(paid, { type: 'ReportHintFailure', reason: 'prueba' }))).toBe(0);
  });

  it('al aceptar la última carta se pasa al final sin tocar el resultado', () => {
    const game = run(timed(30), ...heard);
    const done = { ...run(game, { type: 'TimeOut', roundId: game.round!.id }), phase: 'finished' as const, outcome: { kind: 'winner' as const, teamId: game.teams[0]!.id, via: 'placement' as const } };
    const final = view(run(done, { type: 'Continue' }));
    expect(final).toMatchObject({ phase: 'finished', round: null, outcome: done.outcome });
    expect(() => run(run(done, { type: 'Continue' }), { type: 'Continue' })).toThrow();
  });
});

describe('ventaja y pista del año', () => {
  const table = (extra: object, headStart?: number) => run(createState(
    { mode: 'iconic', ...extra, teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1, ...(headStart ? { headStart } : {}) }] },
    { id: 'game', seed: 782, songs: demoSongs },
  ), { type: 'StartGame' });
  const heard: Command[] = [
    { type: 'StartTurn' },
    { type: 'ReportPlayback', clip: 'main', event: 'started' },
    { type: 'ReportPlayback', clip: 'main', event: 'completed' },
  ];

  it('reparte de más solo al equipo con ventaja, en orden y sin repetir cartas', () => {
    const { teams } = view(table({ startingCards: 2 }, 3));
    expect(teams.map((team) => team.cards.length)).toEqual([2, 5]);
    expect(teams.map((team) => team.headStart)).toEqual([undefined, 3]);
    const years = teams[1]!.cards.map((card) => card.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(new Set(teams.flatMap((team) => team.cards.map((card) => card.id))).size).toBe(7);
  });

  it('la ventaja no puede dar la partida ganada', () => {
    expect(() => table({ targetCards: 4, startingCards: 1 }, 3)).toThrow('ya tendría las cartas');
    expect(view(table({ targetCards: 4, startingCards: 1 }, 2)).phase).toBe('between_turns');
  });

  it('la pista cuesta una ficha, sale una vez por turno y se va con él', () => {
    const game = run(table({ clues: true }), ...heard);
    expect(view(game).round!.clue).toBeNull();
    const paid = run(game, { type: 'UnlockClue' });
    const { round, teams } = view(paid);
    expect(round!.clue).toBeTruthy();
    expect(teams[paid.turn]!.tokens).toBe(1);
    expect(teams[paid.turn]!.stats!.spent).toBe(1);
    expect(round!.clue).toBe(view(run(paid, { type: 'UnlockClue' })).round!.clue);
    expect(view(run(paid, { type: 'UnlockClue' })).teams[paid.turn]!.tokens).toBe(1);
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
