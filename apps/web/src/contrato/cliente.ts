import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, GapRef, PackId } from './tipos';
import type { ClockSource } from '../partida/reloj';

/** Una carta que se está colocando y aún no se ha confirmado. No cambia la partida: solo se enseña. */
export interface Aim {
  roundId: string;
  /** Quien la coloca: el equipo en turno o el rival que hace HITSTER. */
  teamId: string;
  /** Está colocando. Un rival que cancela su HITSTER deja de hacerlo. */
  placing: boolean;
  /** null si aún no ha elegido sitio. */
  gap: GapRef | null;
  /** La lleva en la mano: el sitio es el que tiene debajo, todavía sin soltar. */
  held: boolean;
}

/**
 * Única puerta de la interfaz a la partida. Las pantallas no saben si detrás
 * hay un simulador o la API: cada método corresponde a una ruta de PLAN.md 5.3.
 */
export interface GameClient {
  /** POST /games */
  createGame(input: CreateGameInput): Promise<CommandResult>;
  /** GET /catalog. Familias elegibles, en total y por año, para avisar si el mazo es corto. Con `pack`, solo las suyas. */
  catalog(pack?: PackId | null): Promise<CatalogInfo>;
  /** GET /games/:id */
  getGame(gameId: string): Promise<GameView | null>;
  /** Partida sin terminar del grupo habitual, para «Continuar partida». */
  getCurrentGame(): Promise<GameView | null>;
  /** POST /games/:id/commands */
  send(gameId: string, envelope: CommandEnvelope): Promise<CommandResult>;
  /** GET /games/:id/audio/:clipRef. Devuelve una URL que entiende `<audio>`. */
  clipUrl(gameId: string, clipRef: string): Promise<string>;
  /** GET /games/:id/cards/:songId/audio. Parte icónica de una carta que ya está a la vista. Un mando no la tiene. */
  songUrl(gameId: string, songId: string): Promise<string>;
  /** Audio propio para la prueba de sonido previa a la partida. */
  soundCheckUrl(): Promise<string>;
  /** POST /games/:id/answer-reports. Aviso de catálogo; no cambia el marcador. */
  reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult>;
  /** Con mandos conectados: avisa de cada cambio de partida, lo haga quien lo haga. */
  watch?(listener: (game: GameView) => void): () => void;
  /** Con mandos: avisa cuando empieza otra partida, para que todos vayan a ella. */
  onGameStarted?(listener: (gameId: string) => void): () => void;
  /** Con mandos: enseña a los demás dónde se está colocando la carta en este dispositivo. */
  aim?(aim: Aim): void;
  /** Con mandos: lo último que se ha enseñado, lo haya hecho quien lo haya hecho. */
  aimed?(): Aim | null;
  /** El contador de la mesa, si lo hay. Lo lleva la pantalla que tiene la partida. */
  clock?: ClockSource;
  /** Con mandos: avisa cuando se coloca en otro dispositivo. */
  onAim?(listener: (aim: Aim) => void): () => void;
}
