/**
 * Contrato provisional de la partida, tal y como lo necesita la interfaz.
 *
 * Vive en apps/web hasta que exista packages/contracts. Cuando llegue, este
 * archivo pasa a reexportar aquellos tipos y las pantallas no cambian.
 * Las diferencias con PLAN.md 5.3 están explicadas en PETICIONES.md.
 */

/** Modo de audio: primeros diez segundos o diez segundos icónicos. */
export type AudioMode = 'intro' | 'iconic';

export type Phase =
  | 'setup'
  | 'between_turns'
  | 'listening'
  | 'placing'
  | 'challenging'
  | 'result'
  | 'finished';

/** Un hueco se nombra por sus cartas vecinas. `null` es un extremo de la línea. */
export interface GapRef {
  leftCardId: string | null;
  rightCardId: string | null;
}

export type CardSource = 'initial' | 'placement' | 'challenge' | 'purchase';

/** Carta ya adjudicada o revelada. Nunca describe la carta oculta del turno. */
export interface CardView {
  id: string;
  title: string;
  artist: string;
  year: number;
  source: CardSource;
  /** Ruta pública de la miniatura, si el catálogo la tiene. */
  cover?: string;
}

export interface TeamView {
  id: string;
  name: string;
  /** Índice del distintivo, estable durante toda la partida. */
  badge: number;
  tokens: number;
  /** Línea temporal, de la más antigua a la más reciente. */
  cards: CardView[];
}

/**
 * `locked` sin pagar, `ready` sin empezar, `in_progress` empezado y sin terminar,
 * `heard` oído entero al menos una vez, `failed` retirado por fallo definitivo,
 * `closed` cerrado al confirmar la posición.
 */
export type ClipStatus = 'locked' | 'ready' | 'in_progress' | 'heard' | 'failed' | 'closed';

export interface ClipView {
  kind: AudioMode;
  /** Referencia opaca. `null` mientras el clip no se pueda pedir. */
  ref: string | null;
  durationMs: number;
  status: ClipStatus;
  /** Ya se oyó entero alguna vez, aunque ahora suene una repetición. */
  completedOnce: boolean;
  replaysLeft: number;
}

export interface ChallengeView {
  teamId: string;
  gap: GapRef;
  /** Orden de confirmación, desde 1. Decide quién gana si aciertan varios. */
  order: number;
}

export interface Answer {
  artist: string;
  title: string;
}

export interface TokenMovement {
  teamId: string;
  amount: number;
  reason: 'answer' | 'challenge' | 'hint' | 'hint_refund' | 'purchase';
}

export interface RoundResult {
  card: CardView;
  /** Huecos de la línea del equipo activo donde el año era válido. */
  validGaps: GapRef[];
  placementCorrect: boolean;
  /** `null` cuando nadie acertó y la carta se descarta. */
  awardedTo: string | null;
  answer: {
    submitted: Answer;
    artistCorrect: boolean;
    titleCorrect: boolean;
    /** Se ganó la ficha. Falso si ya estaban en el máximo. */
    tokenAwarded: boolean;
    atTokenCap: boolean;
  };
  challenges: (ChallengeView & { correct: boolean; won: boolean })[];
  movements: TokenMovement[];
}

export interface RoundView {
  id: string;
  number: number;
  teamId: string;
  main: ClipView;
  /** Solo existe en el modo Primeros 10 s. */
  hint: (ClipView & { refunded: boolean }) | null;
  /** Cuántas canciones se han cambiado en este turno por fallo de audio. */
  replacements: number;
  placement: { gap: GapRef } | null;
  challenges: ChallengeView[];
  passes: string[];
  /** Rivales que aún pueden desafiar y no han decidido, en orden de mesa. */
  pendingRivals: string[];
  result: RoundResult | null;
}

export type Outcome =
  | { kind: 'winner'; teamId: string; via: Exclude<CardSource, 'initial'> }
  | { kind: 'deck_exhausted' };

export interface GameConfig {
  targetCards: number;
  startingTokens: number;
  maxTokens: number;
  costs: { purchase: number; challenge: number; hint: number };
}

export interface GameView {
  id: string;
  /** Sube con cada comando aceptado. Se envía como `expectedVersion`. */
  version: number;
  phase: Phase;
  mode: AudioMode;
  config: GameConfig;
  /** Equipos en orden de mesa. */
  teams: TeamView[];
  /** Equipo del turno en curso o, entre turnos, el siguiente en jugar. */
  activeTeamId: string;
  deckRemaining: number;
  /** Familias elegibles del catálogo de esta partida. */
  catalogFamilies: number;
  /** Equipos que ya han comprado en la ventana actual. */
  purchasedThisWindow: string[];
  lastPurchase: { teamId: string; card: CardView } | null;
  round: RoundView | null;
  outcome: Outcome | null;
}

export type Command =
  | { type: 'StartGame' }
  | { type: 'BuyCard'; teamId: string }
  | { type: 'StartTurn' }
  | { type: 'ReportPlayback'; clip: 'main' | 'hint'; event: 'started' | 'completed'; roundId?: string }
  | { type: 'ReportHintFailure'; reason: string }
  | { type: 'ReplaceCard'; reason: string }
  | { type: 'UnlockHint' }
  | { type: 'SubmitPlacement'; gap: GapRef; answer: Answer }
  | { type: 'Challenge'; teamId: string; gap: GapRef }
  | { type: 'PassChallenge'; teamId: string }
  | { type: 'Reveal' }
  | { type: 'Continue' }
  /** Ficha por artista y título dichos en voz alta. El simulador la aplica; la API aún no. */
  | { type: 'AwardSpokenAnswer' };

export interface CommandEnvelope {
  commandId: string;
  expectedVersion: number;
  command: Command;
}

export type ErrorCode =
  | 'invalid_setup'
  | 'invalid_phase'
  | 'insufficient_tokens'
  | 'already_purchased'
  | 'deck_empty'
  | 'gap_invalid'
  | 'gap_taken'
  | 'already_decided'
  | 'not_allowed'
  | 'version_conflict'
  | 'not_found'
  | 'network';

export interface GameError {
  code: ErrorCode;
  message: string;
}

export type CommandResult =
  | { ok: true; game: GameView }
  /** En un rechazo, `game` trae el estado vigente para volver a pintarlo. */
  | { ok: false; error: GameError; game: GameView | null };

export interface CreateGameInput {
  teams: { name: string; badge: number }[];
  mode: AudioMode;
}

/** Tamaño del catálogo elegible, para avisar antes de empezar. */
export interface CatalogInfo {
  families: number;
}
