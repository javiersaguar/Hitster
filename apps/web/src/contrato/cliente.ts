import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from './tipos';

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
  /** Audio propio para la prueba de sonido previa a la partida. */
  soundCheckUrl(): Promise<string>;
  /** POST /games/:id/answer-reports. Aviso de catálogo; no cambia el marcador. */
  reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult>;
  /** Con mandos conectados: avisa de cada cambio de partida, lo haga quien lo haga. */
  watch?(listener: (game: GameView) => void): () => void;
  /** Con mandos: avisa cuando empieza otra partida, para que todos vayan a ella. */
  onGameStarted?(listener: (gameId: string) => void): () => void;
}
