/** Reglas de la mesa compartida, independientes del almacenamiento y de la interfaz. */
import { DEFAULT_STARTING_CARDS, DEFAULT_TARGET_CARDS, pickClue } from '@hitster/contracts';
import { gapsOf, sameGap } from './gaps.ts';
import type {
  Answer,
  AudioMode,
  CardSource,
  CardView,
  ClipStatus,
  ClipView,
  Command,
  CreateGameInput,
  ErrorCode,
  GameConfig,
  GameView,
  GapRef,
  Outcome,
  Phase,
  RoundResult,
  TeamStats,
  TokenMovement,
} from '@hitster/contracts';
import { createRandom } from './random.ts';
import { extraCards, familyCount, isInPool, minimumDeck, requireSong, type Catalog, type Song } from './catalog.ts';
import { buildDeck, draw, pruneDeck, type Deck } from './deck.ts';
import { matches } from './answers.ts';

/** Duración por defecto de un corte. La partida puede pedir otra. */
export const CLIP_MS = 10_000;
const FREE_REPLAYS = 1;

interface Clip {
  kind: AudioMode;
  status: ClipStatus;
  completedOnce: boolean;
  replaysLeft: number;
}

interface Card {
  songId: string;
  source: CardSource;
}

interface Round {
  id: string;
  number: number;
  teamId: string;
  songId: string;
  main: Clip;
  hint: (Clip & { paid: boolean; refunded: boolean }) | null;
  replacements: number;
  placement: { gap: GapRef; answer: Answer } | null;
  challenges: { teamId: string; gap: GapRef; order: number }[];
  passes: string[];
  /** Las partidas guardadas de antes no lo traen. */
  accepted?: string | null;
  /** Las partidas guardadas de antes no la traen. */
  clue?: string | null;
  movements: TokenMovement[];
  result: RoundResult | null;
}

export interface GameState {
  id: string;
  version: number;
  phase: Phase;
  mode: AudioMode;
  config: GameConfig;
  teams: { id: string; name: string; badge: number; tokens: number; cards: Card[]; headStart?: number; stats?: TeamStats }[];
  turn: number;
  deck: Deck;
  tokenMovements: TokenMovement[];
  purchasedThisWindow: string[];
  lastPurchase: { teamId: string; songId: string } | null;
  roundCount: number;
  round: Round | null;
  outcome: Outcome | null;
  /** Pistas del año ya vistas, de la más antigua a la más reciente. */
  usedClues?: string[];
}

export class RuleError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const defaultConfig: GameConfig = {
  targetCards: DEFAULT_TARGET_CARDS,
  startingCards: DEFAULT_STARTING_CARDS,
  purchaseTiming: 'between_turns',
  pack: null,
  years: null,
  genres: null,
  fame: null,
  clipSeconds: CLIP_MS / 1_000,
  hintSeconds: CLIP_MS / 1_000,
  turnSeconds: null,
  challengeSeconds: null,
  clues: false,
  startingTokens: 2,
  maxTokens: 5,
  costs: { purchase: 2, challenge: 1, hint: 1, clue: 1 },
};

export interface Setup {
  id: string;
  seed: number;
  songs: readonly Song[];
  /** Familias expuestas en orden de más reciente a más antigua. */
  recent?: readonly string[];
}

export function createState(input: CreateGameInput, setup: Setup): GameState {
  const names = input.teams.map((t) => t.name.trim());
  if (names.length < 2) throw new RuleError('invalid_setup', 'Hacen falta al menos dos equipos.');
  if (names.some((n) => !n)) throw new RuleError('invalid_setup', 'Todos los equipos necesitan un nombre.');
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
    throw new RuleError('invalid_setup', 'Hay dos equipos con el mismo nombre.');
  }

  const years = input.years ?? null;
  if (years && years.from > years.to) throw new RuleError('invalid_setup', 'El primer año no puede ser posterior al último.');
  const config: GameConfig = {
    ...defaultConfig,
    pack: input.pack ?? null,
    years,
    genres: input.genres?.length ? [...input.genres] : null,
    fame: input.fame ? { ...input.fame } : null,
    clipSeconds: input.clipSeconds ?? defaultConfig.clipSeconds,
    hintSeconds: input.hintSeconds ?? defaultConfig.hintSeconds,
    turnSeconds: input.turnSeconds ?? null,
    challengeSeconds: input.challengeSeconds ?? null,
    clues: input.clues ?? false,
    targetCards: input.targetCards ?? defaultConfig.targetCards,
    startingCards: input.startingCards ?? defaultConfig.startingCards,
    purchaseTiming: input.purchaseTiming ?? defaultConfig.purchaseTiming,
  };
  if (config.fame && config.fame.from > config.fame.to) {
    throw new RuleError('invalid_setup', 'El mínimo de conocidas no puede pasar del máximo.');
  }
  if (config.startingCards < 1 || config.startingCards >= config.targetCards) {
    throw new RuleError('invalid_setup', 'Las cartas de salida tienen que ser menos que las de ganar.');
  }
  if (input.teams.some(({ headStart = 0 }) => headStart < 0 || config.startingCards + headStart >= config.targetCards)) {
    throw new RuleError('invalid_setup', 'Con la ventaja, un equipo ya tendría las cartas para ganar.');
  }

  const random = createRandom(setup.seed);
  return {
    id: setup.id,
    version: 1,
    phase: 'setup',
    mode: input.mode,
    config,
    teams: input.teams.map((t, i) => ({
      id: `equipo-${i + 1}`,
      name: t.name.trim(),
      badge: t.badge,
      tokens: defaultConfig.startingTokens,
      cards: [],
      ...(t.headStart && { headStart: t.headStart }),
      stats: { turns: 0, spent: 0 },
    })),
    turn: Math.floor(random() * input.teams.length),
    deck: buildDeck(setup.songs.filter((song) => isInPool(song, config)), setup.recent ?? [], setup.seed, years),
    tokenMovements: [],
    purchasedThisWindow: [],
    lastPurchase: null,
    roundCount: 0,
    round: null,
    outcome: null,
  };
}

function insertSorted(catalog: Catalog, cards: Card[], card: Card): void {
  const year = requireSong(catalog, card.songId).year;
  const at = cards.findIndex((entry) => requireSong(catalog, entry.songId).year > year);
  cards.splice(at === -1 ? cards.length : at, 0, card);
}

function toCardView(catalog: Catalog, card: Card): CardView {
  const song = requireSong(catalog, card.songId);
  return {
    id: card.songId,
    title: song.title,
    artist: song.artist,
    year: song.year,
    source: card.source,
    ...(song.cover ? { cover: song.cover } : {}),
  };
}

function gapIsValid(line: CardView[], gap: GapRef, year: number): boolean {
  const left = line.find((c) => c.id === gap.leftCardId);
  const right = line.find((c) => c.id === gap.rightCardId);
  return (!left || left.year <= year) && (!right || year <= right.year);
}

const newClip = (kind: AudioMode, status: ClipStatus): Clip => ({
  kind,
  status,
  completedOnce: false,
  replaysLeft: FREE_REPLAYS,
});

function openRound(state: GameState, replacements: number, catalog: Catalog): void {
  const songId = draw(state.deck, catalog);
  if (!songId) {
    state.round = null;
    state.phase = 'finished';
    state.outcome = { kind: 'deck_exhausted' };
    return;
  }
  if (!replacements) state.roundCount += 1;
  state.round = {
    id: `turno-${state.roundCount}${replacements ? `-${replacements}` : ''}`,
    number: state.roundCount,
    teamId: state.teams[state.turn]!.id,
    songId,
    main: newClip(state.mode, 'ready'),
    hint: state.mode === 'intro' ? { ...newClip('iconic', 'locked'), paid: false, refunded: false } : null,
    replacements,
    placement: null,
    challenges: [],
    passes: [],
    movements: [],
    result: null,
  };
  state.phase = 'listening';
}

function pendingRivals(state: GameState): string[] {
  const round = state.round;
  if (state.phase !== 'challenging' || !round?.placement) return [];
  const active = state.teams.find((t) => t.id === round.teamId)!;
  const taken = 1 + round.challenges.length;
  if (taken >= active.cards.length + 1) return [];
  return state.teams
    .filter(
      (t) =>
        t.id !== round.teamId &&
        // Quien ya ha aceptado ha pagado, aunque fuera su última ficha.
        (t.tokens >= state.config.costs.challenge || round.accepted === t.id) &&
        !round.passes.includes(t.id) &&
        !round.challenges.some((c) => c.teamId === t.id),
    )
    .map((t) => t.id);
}

/** Aplica un comando y devuelve el estado nuevo. Lanza RuleError sin tocar nada si no procede. */
export function apply(previous: GameState, command: Command, catalog: Catalog, eligible?: ReadonlySet<string>): GameState {
  const state = structuredClone(previous);
  if (eligible) pruneDeck(state.deck, eligible);
  const cardView = (card: Card) => toCardView(catalog, card);
  const { costs, targetCards, startingCards, purchaseTiming, maxTokens, turnSeconds, clues } = configOf(state);
  const team = (id: string) => {
    const found = state.teams.find((t) => t.id === id);
    if (!found) throw new RuleError('not_allowed', 'Ese equipo no juega esta partida.');
    return found;
  };
  const inPhase = (...phases: Phase[]) => {
    if (!phases.includes(state.phase)) throw new RuleError('invalid_phase', 'Esa acción ya no toca en este momento.');
  };
  const round = () => {
    if (!state.round) throw new RuleError('invalid_phase', 'No hay ningún turno abierto.');
    return state.round;
  };
  const movement = (entry: TokenMovement) => {
    state.tokenMovements.push(entry);
    state.round?.movements.push(entry);
  };
  const charge = (teamId: string, amount: number, reason: TokenMovement['reason']) => {
    const payer = team(teamId);
    if (payer.tokens < amount) throw new RuleError('insufficient_tokens', `No hay fichas suficientes en ${payer.name}.`);
    payer.tokens -= amount;
    if (payer.stats) payer.stats.spent += amount;
    movement({ teamId, amount: -amount, reason });
  };
  const winIfComplete = (teamId: string, via: Exclude<CardSource, 'initial'>) => {
    if (team(teamId).cards.length < targetCards) return false;
    state.phase = 'finished';
    state.outcome = { kind: 'winner', teamId, via };
    return true;
  };

  switch (command.type) {
    case 'StartGame': {
      inPhase('setup');
      if (state.deck.ids.length < minimumDeck(state.teams.length, targetCards, startingCards, extraCards(state.teams))) {
        throw new RuleError('deck_empty', 'El mazo es demasiado pequeño para que un equipo llegue a la meta.');
      }
      for (let i = 0; i < targetCards; i++) {
        for (const t of state.teams) {
          if (i < startingCards + (t.headStart ?? 0)) insertSorted(catalog, t.cards, { songId: draw(state.deck, catalog)!, source: 'initial' });
        }
      }
      state.phase = 'between_turns';
      break;
    }

    case 'BuyCard': {
      if (purchaseTiming === 'during_song') {
        inPhase('listening', 'placing');
        const r = round();
        if (command.teamId !== r.teamId) throw new RuleError('not_allowed', 'Solo puede comprarla el equipo del turno.');
        if (state.phase === 'listening' && r.main.status !== 'in_progress') {
          throw new RuleError('not_allowed', 'Escuchad la canción antes de comprarla.');
        }
        const buyer = team(r.teamId);
        const song = requireSong(catalog, r.songId);
        const line = buyer.cards.map(cardView);
        charge(buyer.id, costs.purchase, 'purchase');
        insertSorted(catalog, buyer.cards, { songId: song.id, source: 'purchase' });
        r.main.status = 'closed';
        if (r.hint) r.hint.status = r.hint.status === 'failed' ? 'failed' : 'closed';
        r.result = {
          card: cardView({ songId: song.id, source: 'purchase' }),
          validGaps: gapsOf(line).filter((g) => gapIsValid(line, g, song.year)),
          placementCorrect: false,
          purchased: true,
          awardedTo: buyer.id,
          answer: { submitted: { artist: '', title: '' }, artistCorrect: false, titleCorrect: false, tokenAwarded: false, atTokenCap: false },
          challenges: [],
          movements: r.movements,
        };
        state.phase = 'result';
        winIfComplete(buyer.id, 'purchase');
        break;
      }
      inPhase('between_turns');
      if (state.purchasedThisWindow.includes(command.teamId)) {
        throw new RuleError('already_purchased', 'Solo se permite una compra por equipo antes de cada turno.');
      }
      if (!state.deck.ids.length) throw new RuleError('deck_empty', 'No quedan cartas en el mazo.');
      state.round = null;
      charge(command.teamId, costs.purchase, 'purchase');
      const songId = draw(state.deck, catalog)!;
      insertSorted(catalog, team(command.teamId).cards, { songId, source: 'purchase' });
      state.purchasedThisWindow.push(command.teamId);
      state.lastPurchase = { teamId: command.teamId, songId };
      winIfComplete(command.teamId, 'purchase');
      break;
    }

    case 'StartTurn': {
      inPhase('between_turns');
      state.lastPurchase = null;
      openRound(state, 0, catalog);
      break;
    }

    case 'ReportPlayback': {
      // Si se confirmó con el disco sonando, el final de esa escucha llega tarde y ya no cuenta.
      if (command.event === 'completed' && (state.round?.placement || state.round?.result)) break;
      inPhase('listening', 'placing');
      const currentRound = round();
      if (command.roundId && command.roundId !== currentRound.id) {
        throw new RuleError('not_allowed', 'El fragmento corresponde a un turno anterior.');
      }
      const clip = command.clip === 'main' ? currentRound.main : currentRound.hint;
      if (!clip) throw new RuleError('not_allowed', 'Ese fragmento no existe en este modo.');
      if (command.event === 'started') {
        if (clip.status === 'in_progress') break;
        if (clip.status === 'heard') {
          if (!clip.replaysLeft) throw new RuleError('not_allowed', 'Ya habéis usado la repetición.');
          clip.replaysLeft -= 1;
        } else if (clip.status !== 'ready') {
          throw new RuleError('not_allowed', 'Ese fragmento no está disponible.');
        }
        clip.status = 'in_progress';
      } else if (clip.status === 'in_progress') {
        clip.status = 'heard';
        clip.completedOnce = true;
        if (command.clip === 'main') state.phase = 'placing';
      } else if (clip.status !== 'heard') {
        throw new RuleError('not_allowed', 'Ese fragmento aún no se está reproduciendo.');
      }
      break;
    }

    case 'UnlockHint': {
      inPhase('placing');
      const hint = round().hint;
      if (!hint) throw new RuleError('not_allowed', 'En este modo ya suena la parte icónica.');
      if (hint.paid) break;
      charge(round().teamId, costs.hint, 'hint');
      hint.paid = true;
      hint.status = 'ready';
      break;
    }

    case 'UnlockClue': {
      inPhase('placing');
      if (!clues) throw new RuleError('not_allowed', 'Esta partida se juega sin pistas del año.');
      const r = round();
      if (r.clue) break;
      const used = state.usedClues ?? [];
      const clue = pickClue(requireSong(catalog, r.songId), used, createRandom(state.deck.seed + state.roundCount));
      if (!clue) throw new RuleError('not_allowed', 'No hay ninguna pista para esta canción. Conserváis la ficha.');
      charge(r.teamId, costs.clue, 'clue');
      r.clue = clue.text;
      state.usedClues = [...used, clue.id];
      break;
    }

    case 'ReportHintFailure': {
      inPhase('placing');
      const hint = round().hint;
      if (!hint?.paid || hint.status === 'failed') break;
      hint.status = 'failed';
      if (!hint.completedOnce) {
        const payer = team(round().teamId);
        payer.tokens += costs.hint;
        if (payer.stats) payer.stats.spent -= costs.hint;
        hint.refunded = true;
        movement({ teamId: round().teamId, amount: costs.hint, reason: 'hint_refund' });
      }
      break;
    }

    case 'ReplaceCard': {
      inPhase('listening');
      // El turno técnico se anula: misma prioridad, mismo equipo y otra familia.
      openRound(state, round().replacements + 1, catalog);
      break;
    }

    case 'SubmitPlacement': {
      // Se puede confirmar mientras suena. Antes de pulsar el disco, no: la carta sigue sin oírse.
      inPhase('listening', 'placing');
      if (state.phase === 'listening' && round().main.status !== 'in_progress') {
        throw new RuleError('not_allowed', 'Escuchad la canción antes de confirmar.');
      }
      const line = team(round().teamId).cards.map(cardView);
      if (!gapsOf(line).some((g) => sameGap(g, command.gap))) {
        throw new RuleError('gap_invalid', 'Ese hueco no está en la línea del equipo.');
      }
      round().placement = { gap: command.gap, answer: command.answer };
      round().main.status = 'closed';
      if (round().hint) round().hint!.status = round().hint!.status === 'failed' ? 'failed' : 'closed';
      state.phase = 'challenging';
      break;
    }

    case 'AcceptChallenge': {
      inPhase('challenging');
      const r = round();
      const rival = team(command.teamId);
      if (r.accepted === rival.id) break;
      if (r.accepted) throw new RuleError('not_allowed', `${team(r.accepted).name} está eligiendo sitio.`);
      if (rival.id === r.teamId) throw new RuleError('not_allowed', 'El equipo del turno no puede desafiarse.');
      if (rival.tokens >= costs.challenge && !pendingRivals(state).includes(rival.id)) {
        throw new RuleError('already_decided', `La decisión de ${rival.name} ya está tomada.`);
      }
      charge(rival.id, costs.challenge, 'challenge');
      r.accepted = rival.id;
      break;
    }

    case 'Challenge': {
      inPhase('challenging');
      const r = round();
      const rival = team(command.teamId);
      if (rival.id === r.teamId) throw new RuleError('not_allowed', 'El equipo del turno no puede desafiarse.');
      if (r.passes.includes(rival.id) || r.challenges.some((c) => c.teamId === rival.id)) {
        throw new RuleError('already_decided', `La decisión de ${rival.name} ya está tomada.`);
      }
      const line = team(r.teamId).cards.map(cardView);
      if (!gapsOf(line).some((g) => sameGap(g, command.gap))) {
        throw new RuleError('gap_invalid', 'Ese hueco no está en la línea del equipo.');
      }
      if (sameGap(r.placement!.gap, command.gap) || r.challenges.some((c) => sameGap(c.gap, command.gap))) {
        throw new RuleError('gap_taken', 'Ese hueco ya está elegido. Probad con otro.');
      }
      if (r.accepted && r.accepted !== rival.id) throw new RuleError('not_allowed', `${team(r.accepted).name} está eligiendo sitio.`);
      if (!r.accepted) charge(rival.id, costs.challenge, 'challenge');
      r.accepted = null;
      r.challenges.push({ teamId: rival.id, gap: command.gap, order: r.challenges.length + 1 });
      break;
    }

    case 'PassChallenge': {
      inPhase('challenging');
      if (!pendingRivals(state).includes(command.teamId)) {
        throw new RuleError('already_decided', `La decisión de ${team(command.teamId).name} ya está tomada.`);
      }
      if (round().accepted === command.teamId) {
        // Solo el contador puede cerrar un HITSTER aceptado.
        if (!command.forfeit || !turnSeconds) throw new RuleError('not_allowed', 'El HITSTER ya está aceptado y no se puede cancelar.');
        round().accepted = null;
      }
      round().passes.push(command.teamId);
      break;
    }

    case 'TimeOut': {
      inPhase('placing');
      const r = round();
      if (!turnSeconds) throw new RuleError('not_allowed', 'Esta partida se juega sin contador.');
      if (command.roundId !== r.id) throw new RuleError('not_allowed', 'Ese tiempo era de un turno anterior.');
      const active = team(r.teamId);
      const song = requireSong(catalog, r.songId);
      const line = active.cards.map(cardView);
      r.main.status = 'closed';
      if (r.hint) r.hint.status = r.hint.status === 'failed' ? 'failed' : 'closed';
      if (active.stats) active.stats.turns += 1;
      r.result = {
        card: cardView({ songId: song.id, source: 'placement' }),
        validGaps: gapsOf(line).filter((g) => gapIsValid(line, g, song.year)),
        placementCorrect: false,
        timedOut: true,
        awardedTo: null,
        answer: { submitted: { artist: '', title: '' }, artistCorrect: false, titleCorrect: false, tokenAwarded: false, atTokenCap: false },
        challenges: [],
        movements: r.movements,
      };
      state.phase = 'result';
      break;
    }

    case 'Reveal': {
      inPhase('challenging');
      if (pendingRivals(state).length) throw new RuleError('not_allowed', 'Faltan rivales por decidir.');
      const r = round();
      const active = team(r.teamId);
      const song = requireSong(catalog, r.songId);
      const line = active.cards.map(cardView);
      const { gap, answer } = r.placement!;
      const placementCorrect = gapIsValid(line, gap, song.year);

      const judged = r.challenges.map((c) => ({ ...c, correct: gapIsValid(line, c.gap, song.year), won: false }));
      const winner = placementCorrect ? undefined : judged.find((c) => c.correct);
      if (winner) winner.won = true;

      const artistCorrect = matches(answer.artist, [song.artist, ...(song.artistAliases ?? [])]);
      const titleCorrect = matches(answer.title, [song.title, ...(song.titleAliases ?? [])]);
      const atTokenCap = artistCorrect && titleCorrect && active.tokens >= maxTokens;
      const tokenAwarded = artistCorrect && titleCorrect && !atTokenCap;
      if (tokenAwarded) {
        active.tokens += 1;
        movement({ teamId: active.id, amount: 1, reason: 'answer' });
      }

      if (active.stats) active.stats.turns += 1;
      const awardedTo = placementCorrect ? active.id : (winner?.teamId ?? null);
      const source: CardSource = placementCorrect ? 'placement' : 'challenge';
      if (placementCorrect) {
        const at = gap.leftCardId ? active.cards.findIndex((c) => c.songId === gap.leftCardId) + 1 : 0;
        active.cards.splice(at, 0, { songId: song.id, source });
      } else if (winner) {
        insertSorted(catalog, team(winner.teamId).cards, { songId: song.id, source });
      }

      r.result = {
        card: cardView({ songId: song.id, source }),
        validGaps: gapsOf(line).filter((g) => gapIsValid(line, g, song.year)),
        placementCorrect,
        awardedTo,
        answer: { submitted: answer, artistCorrect, titleCorrect, tokenAwarded, atTokenCap },
        challenges: judged,
        movements: r.movements,
      };
      state.phase = 'result';
      if (awardedTo) winIfComplete(awardedTo, placementCorrect ? 'placement' : 'challenge');
      break;
    }

    case 'AwardSpokenAnswer': {
      inPhase('result', 'finished');
      const current = round();
      const result = current.result;
      if (!result) throw new RuleError('invalid_phase', 'Todavía no hay solución que juzgar.');
      if (result.purchased) throw new RuleError('not_allowed', 'Una canción comprada no da ficha.');
      if (result.timedOut) throw new RuleError('not_allowed', 'Sin colocar la carta a tiempo no hay ficha.');
      if (result.answer.tokenAwarded) break;
      const active = team(current.teamId);
      const atTokenCap = active.tokens >= maxTokens;
      result.answer = {
        ...result.answer,
        artistCorrect: true,
        titleCorrect: true,
        tokenAwarded: !atTokenCap,
        atTokenCap,
      };
      if (!atTokenCap) {
        active.tokens += 1;
        movement({ teamId: active.id, amount: 1, reason: 'answer' });
        result.movements = current.movements;
      }
      break;
    }

    case 'Continue': {
      if (state.phase === 'finished' && state.round?.result) {
        // La última solución ya está vista: sin ronda, todas las pantallas enseñan el final.
        state.round = null;
        break;
      }
      inPhase('result');
      state.turn = (state.turn + 1) % state.teams.length;
      state.round = null;
      state.purchasedThisWindow = [];
      state.lastPurchase = null;
      state.phase = 'between_turns';
      if (!state.deck.ids.length) {
        state.phase = 'finished';
        state.outcome = { kind: 'deck_exhausted' };
      }
      break;
    }
  }

  state.version += 1;
  return state;
}

export const clipRef = (round: Pick<Round, 'id'>, clip: 'main' | 'hint') => `${round.id}-${clip === 'main' ? 'a' : 'b'}`;

/** Las partidas guardadas antes de estos ajustes no los traen. */
export const configOf = (state: Pick<GameState, 'config'>): GameConfig => ({
  ...defaultConfig,
  ...state.config,
  costs: { ...defaultConfig.costs, ...state.config.costs },
});

/** Estado público. No incluye la canción del turno hasta la revelación. */
export function toView(state: GameState, catalog: Catalog, eligible?: ReadonlySet<string>): GameView {
  const r = state.round;
  const config = configOf(state);
  const cardView = (card: Card) => toCardView(catalog, card);
  const publicClip = (clip: Clip, name: 'main' | 'hint'): ClipView => ({
    kind: clip.kind,
    ref: ['ready', 'in_progress', 'heard'].includes(clip.status) ? clipRef(r!, name) : null,
    durationMs: (name === 'hint' ? config.hintSeconds : config.clipSeconds) * 1_000,
    status: clip.status,
    completedOnce: clip.completedOnce,
    replaysLeft: clip.replaysLeft,
  });
  return {
    id: state.id,
    version: state.version,
    phase: state.phase,
    mode: state.mode,
    config,
    teams: state.teams.map((t) => ({ ...t, cards: t.cards.map(cardView) })),
    activeTeamId: state.teams[state.turn]!.id,
    deckRemaining: eligible ? state.deck.ids.filter((id) => eligible.has(id)).length : state.deck.ids.length,
    catalogFamilies: familyCount(catalog, eligible, config),
    purchasedThisWindow: state.purchasedThisWindow,
    lastPurchase: state.lastPurchase && {
      teamId: state.lastPurchase.teamId,
      card: cardView({ songId: state.lastPurchase.songId, source: 'purchase' }),
    },
    round: r && {
      id: r.id,
      number: r.number,
      teamId: r.teamId,
      main: publicClip(r.main, 'main'),
      hint: r.hint && { ...publicClip(r.hint, 'hint'), refunded: r.hint.refunded },
      clue: r.clue ?? null,
      replacements: r.replacements,
      placement: r.placement && { gap: r.placement.gap },
      challenges: r.challenges,
      passes: r.passes,
      accepted: r.accepted ?? null,
      pendingRivals: pendingRivals(state),
      result: r.result,
    },
    outcome: state.outcome,
  };
}


/** Solo se entrega audio del turno abierto y con acceso concedido. */
const clipHeard = (round: Round | null) =>
  !!round && (['in_progress', 'heard', 'closed'].includes(round.main.status) || !!round.result);

/**
 * Familias que pasan a contar en el historial del grupo.
 * Una carta inicial o comprada se revela al asignarla. La del turno, al oír su primer clip.
 * La repetición, la pista extra y una reconexión no añaden otra exposición.
 */
export function newlyExposed(previous: GameState, next: GameState, catalog: Catalog): string[] {
  const families = new Set<string>();
  const add = (songId: string) => families.add(requireSong(catalog, songId).familyId);

  if (previous.phase === 'setup' && next.phase !== 'setup') {
    for (const team of next.teams) {
      for (const card of team.cards) add(card.songId);
    }
  }
  if (next.lastPurchase && next.lastPurchase.songId !== previous.lastPurchase?.songId) {
    add(next.lastPurchase.songId);
  }
  if (next.round && clipHeard(next.round) && (!previous.round || previous.round.id !== next.round.id || !clipHeard(previous.round))) {
    add(next.round.songId);
  }
  return [...families];
}

export function resolveClip(state: GameState, ref: string): { songId: string; kind: AudioMode } | undefined {
  const round = state.round;
  if (!round || (state.phase !== 'listening' && state.phase !== 'placing')) return undefined;
  const clip = ref === clipRef(round, 'main') ? round.main : ref === clipRef(round, 'hint') ? round.hint : null;
  if (!clip || !['ready', 'in_progress', 'heard'].includes(clip.status)) return undefined;
  return { songId: round.songId, kind: clip.kind };
}
