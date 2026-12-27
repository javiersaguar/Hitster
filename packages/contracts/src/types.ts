import type { PackId } from './packs.ts';

/** Contrato público v1 de la mesa compartida. */
/** Modo de audio: el arranque de la canción o su parte más reconocible. */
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
  /** Cartas de ventaja con las que empezó. Sin ventaja no aparece. */
  headStart?: number;
  /** Para el resumen final. Las partidas guardadas de antes no lo traen. */
  stats?: TeamStats;
}

export interface TeamStats {
  /** Turnos propios resueltos, sin contar los que acabaron comprando la canción. */
  turns: number;
  /** Fichas gastadas, descontando las devueltas. */
  spent: number;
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
  reason: 'answer' | 'challenge' | 'hint' | 'hint_refund' | 'clue' | 'purchase';
}

export interface RoundResult {
  card: CardView;
  /** Huecos de la línea del equipo activo donde el año era válido. */
  validGaps: GapRef[];
  placementCorrect: boolean;
  /** El equipo del turno compró la canción: no hubo colocación ni desafíos. */
  purchased?: boolean;
  /** Se acabó el tiempo sin colocar la carta: no hubo colocación ni desafíos. */
  timedOut?: boolean;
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
  /** Solo existe en el modo Primeros segundos. */
  hint: (ClipView & { refunded: boolean }) | null;
  /** Algo que pasó el año de la canción, si el equipo del turno ha pagado la pista. */
  clue: string | null;
  /** Cuántas canciones se han cambiado en este turno por fallo de audio. */
  replacements: number;
  /** `null` hasta confirmar, y también en el resultado de una canción comprada o sin tiempo. */
  placement: { gap: GapRef } | null;
  challenges: ChallengeView[];
  passes: string[];
  /** El rival que ha aceptado el HITSTER, ya pagado, y está eligiendo hueco. */
  accepted: string | null;
  /** Rivales que aún pueden desafiar y no han decidido, en orden de mesa. */
  pendingRivals: string[];
  result: RoundResult | null;
}

export type Outcome =
  | { kind: 'winner'; teamId: string; via: Exclude<CardSource, 'initial'> }
  | { kind: 'deck_exhausted' };

/** Años de las canciones que pueden salir, ambos incluidos. */
export interface YearRange {
  from: number;
  to: number;
}

/** Géneros del catálogo, los mismos que usa la selección de la biblioteca. */
export const GENRES = [
  'Pop',
  'Rock y alternativo',
  'Soul, R&B, funk y disco',
  'Hip-hop, rap y trap',
  'Música latina',
  'Electrónica y dance',
  'Jazz, blues, country y folk',
  'Canción de autor, flamenco y copla',
] as const;
export type Genre = (typeof GENRES)[number];

/** Índice de lo conocida que es una canción en España: 0, casi nadie; 10, casi todo el mundo. */
export const MIN_FAME = 0;
export const MAX_FAME = 10;
/** Tramo del índice que puede salir, ambos incluidos. */
export interface FameRange {
  from: number;
  to: number;
}

/** Segundos que puede sonar cada corte, en saltos de uno. */
export const MIN_CLIP_SECONDS = 1;
export const MAX_CLIP_SECONDS = 30;
export const DEFAULT_CLIP_SECONDS = 10;
/** Lo que suena la parte icónica al pagarla en el modo Primeros segundos. */
export const DEFAULT_HINT_SECONDS = 10;

/** Segundos para colocar la carta, o para hacer HITSTER, si la mesa pone contador. */
export const MIN_TURN_SECONDS = 20;
export const MAX_TURN_SECONDS = 120;
/** Segundos que tiene cada rival para decir si hace HITSTER, si la mesa pone límite. */
export const MIN_CHALLENGE_SECONDS = 10;
export const MAX_CHALLENGE_SECONDS = 30;

/** Cartas para ganar, contando las de salida. */
export const MIN_TARGET_CARDS = 3;
export const MAX_TARGET_CARDS = 20;
export const DEFAULT_TARGET_CARDS = 10;
/** Cartas de salida de cada equipo. Siempre menos que las de ganar. */
export const MIN_STARTING_CARDS = 1;
export const MAX_STARTING_CARDS = 5;
export const DEFAULT_STARTING_CARDS = 1;

/**
 * Cuándo se compra. `between_turns`: cualquier equipo se lleva una carta del
 * mazo antes de cada turno. `during_song`: el equipo del turno se queda la
 * canción que suena, ya colocada, y su turno termina.
 */
export type PurchaseTiming = 'between_turns' | 'during_song';

export interface GameConfig {
  targetCards: number;
  startingCards: number;
  purchaseTiming: PurchaseTiming;
  /** `null` cuando sale todo el catálogo. También decide la paleta de la mesa. */
  pack: PackId | null;
  /** `null` cuando la partida usa el catálogo entero. */
  years: YearRange | null;
  clipSeconds: number;
  /** Segundos de la parte icónica que se compra en el modo Primeros segundos. */
  hintSeconds: number;
  /** Tiempo para decidir desde que acaba la canción o se acepta el HITSTER. `null` sin contador. */
  turnSeconds: number | null;
  /** Tiempo de cada rival para decir si hace HITSTER. `null` sin límite. */
  challengeSeconds: number | null;
  /** `null` cuando salen todos, también las canciones sin género asignado. */
  genres: Genre[] | null;
  /** `null` cuando salen todas, también las canciones sin índice. */
  fame: FameRange | null;
  /** Se puede pagar una pista sobre el año de la canción. */
  clues: boolean;
  startingTokens: number;
  maxTokens: number;
  costs: { purchase: number; challenge: number; hint: number; clue: number };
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
  /** Paga la pista del año. Una por turno, cuando la canción ya se ha oído. */
  | { type: 'UnlockClue' }
  | { type: 'SubmitPlacement'; gap: GapRef; answer: Answer }
  | { type: 'Challenge'; teamId: string; gap: GapRef }
  /** Acepta el HITSTER: paga la ficha en el momento y ya no se puede echar atrás. */
  | { type: 'AcceptChallenge'; teamId: string }
  /** `forfeit`: se acabó el tiempo de elegir hueco tras aceptar. La ficha no vuelve. */
  | { type: 'PassChallenge'; teamId: string; forfeit?: true }
  /** Se acabó el tiempo y el equipo del turno no había puesto la carta en ningún hueco. */
  | { type: 'TimeOut'; roundId: string }
  | { type: 'Reveal' }
  /** Acepta la solución. En la última carta pasa a la pantalla final en todos los dispositivos. */
  | { type: 'Continue' }
  /** Ficha por artista y título dichos en voz alta, tras revelar. */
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
  /** `headStart`: cartas de más al empezar. Con las de salida no puede llegar a `targetCards`. */
  teams: { name: string; badge: number; headStart?: number }[];
  mode: AudioMode;
  /** Sin paquete, sale todo el catálogo. */
  pack?: PackId;
  /** Sin rango, salen canciones de cualquier año. */
  years?: YearRange;
  /** Por defecto, `DEFAULT_CLIP_SECONDS`. */
  clipSeconds?: number;
  /** Por defecto, `DEFAULT_HINT_SECONDS`. Solo cuenta en el modo `intro`. */
  hintSeconds?: number;
  /** Sin valor, se juega sin contador. */
  turnSeconds?: number;
  /** Sin valor, los rivales deciden sin prisa si hacen HITSTER. */
  challengeSeconds?: number;
  /** Por defecto, sin pistas del año. */
  clues?: boolean;
  /** Sin géneros, salen todos. */
  genres?: Genre[];
  /** Sin tramo, salen canciones más y menos conocidas. */
  fame?: FameRange;
  /** Por defecto, `DEFAULT_TARGET_CARDS`. */
  targetCards?: number;
  /** Por defecto, `DEFAULT_STARTING_CARDS`. Tiene que ser menor que `targetCards`. */
  startingCards?: number;
  /** Por defecto, `between_turns`. */
  purchaseTiming?: PurchaseTiming;
}

/** Tamaño del catálogo elegible, para avisar antes de empezar. */
export interface CatalogInfo {
  families: number;
  /** Familias elegibles por año, para contar las de un rango. */
  byYear: Record<string, number>;
  /** Familias elegibles por género y año, para contar las de una selección. */
  byGenreYear: Record<string, Record<string, number>>;
  /** Familias elegibles por índice de conocida, género y año. Las que no tienen género van en `''`. */
  byFame: Record<string, Record<string, Record<string, number>>>;
  /** Familias elegibles de cada paquete. No depende del paquete que se consulte. */
  byPack: Partial<Record<PackId, number>>;
}
