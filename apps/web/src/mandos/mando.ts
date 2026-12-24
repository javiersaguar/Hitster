import type { ClipName, Player } from '../audio/useReproductor';
import type { PlayerState } from '../audio/reproductor';
import type { Aim, GameClient } from '../contrato/cliente';
import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';
import { ClockStore } from '../partida/reloj';
import type { Link } from './enlace';
import type { Call, CallResult, LobbyTeam, PlayerIntent, Seat, ToController, ToHost } from './protocolo';

/** Tiempo máximo para que la pantalla conteste una orden. */
const REPLY_MS = 15_000;

const lost = (): CommandResult => ({ ok: false, error: { code: 'network', message: 'Se ha perdido la conexión con la pantalla.' }, game: null });

/**
 * El mando habla con la pantalla como si fuera el servidor: cada orden viaja por
 * el canal directo y la pantalla la ejecuta con su propio cliente. No suena nada aquí.
 */
export class RemoteClient implements GameClient {
  private pending = new Map<number, { done: (value: CallResult) => void; fail: (error: Error) => void }>();
  private listeners = new Set<(game: GameView) => void>();
  private next = 1;
  private latest: GameView | null;
  private connected = true;
  /** Equipos de la sala mientras no empieza la partida. */
  lobby: LobbyTeam[] | null;
  private lobbies = new Set<(teams: LobbyTeam[] | null) => void>();
  /** Equipos sin móvil, por su dibujo: también los lleva este mando. */
  free: number[];
  private frees = new Set<(badges: number[]) => void>();
  /** Reflejo del contador de la pantalla. */
  readonly clock = new ClockStore();

  constructor(
    private readonly link: Link,
    welcome: Extract<ToController, { t: 'welcome' }>,
    readonly player: RemotePlayer,
    private readonly onRefused: (message: string) => void,
  ) {
    this.latest = welcome.game;
    this.lobby = welcome.lobby ?? null;
    this.lastAim = welcome.aim ?? null;
    this.free = welcome.free ?? [];
    this.clock.receive(welcome.clock);
    link.onMessage((message) => this.receive(message as ToController));
    link.onClose(() => {
      this.connected = false;
      for (const { fail } of this.pending.values()) fail(new Error('lost'));
      this.pending.clear();
    });
  }

  private receive(message: ToController): void {
    if (message.t === 'reply') {
      const waiting = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (!waiting) return;
      if (message.ok) waiting.done(message.value);
      else waiting.fail(new Error(message.message));
    } else if (message.t === 'game') {
      const switched = this.latest?.id !== message.game.id;
      this.latest = message.game;
      if (switched) for (const listener of this.started) listener(message.game.id);
      for (const listener of this.listeners) listener(message.game);
    } else if (message.t === 'lobby') {
      this.lobby = message.teams;
      for (const listener of this.lobbies) listener(message.teams);
    } else if (message.t === 'player') {
      this.player.receive(message.state);
    } else if (message.t === 'aim') {
      this.lastAim = message.aim;
      for (const listener of this.aims) listener(message.aim);
    } else if (message.t === 'free') {
      this.free = message.badges;
      for (const listener of this.frees) listener(message.badges);
    } else if (message.t === 'clock') {
      this.clock.receive(message.clock);
    } else if (message.t === 'refused') {
      this.onRefused(message.message);
    }
  }

  private call(call: Call): Promise<CallResult> {
    if (!this.connected) return Promise.reject(new Error('lost'));
    const id = this.next++;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        fail(new Error('lost'));
      }, REPLY_MS);
      this.pending.set(id, {
        done: (value) => {
          clearTimeout(timer);
          done(value);
        },
        fail: (error) => {
          clearTimeout(timer);
          fail(error);
        },
      });
      this.link.send({ t: 'call', id, call } satisfies ToHost);
    });
  }

  /** Sitio en la mesa: toda la mesa o un equipo. */
  sit(seat: Seat, name: string): void {
    this.link.send({ t: 'hello', seat, name } satisfies ToHost);
  }

  /** Deja su sitio mientras elige otro. */
  stand(): void {
    this.link.send({ t: 'stand' } satisfies ToHost);
  }

  /** Nombre del equipo de este mando, mientras se espera en la sala. */
  rename(name: string): void {
    this.link.send({ t: 'rename', name } satisfies ToHost);
  }

  onLobby(listener: (teams: LobbyTeam[] | null) => void): void {
    this.lobbies.add(listener);
  }

  onFree(listener: (badges: number[]) => void): void {
    this.frees.add(listener);
  }

  current(): GameView | null {
    return this.latest;
  }

  watch(listener: (game: GameView) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private started = new Set<(gameId: string) => void>();
  onGameStarted(listener: (gameId: string) => void): () => void {
    this.started.add(listener);
    return () => void this.started.delete(listener);
  }

  private lastAim: Aim | null;
  private aims = new Set<(aim: Aim) => void>();
  aimed = () => this.lastAim;

  aim(aim: Aim): void {
    this.lastAim = aim;
    // Por internet solo se cuenta cuando se suelta, para no gastar de más.
    if (this.connected && !(this.link.relayed && aim.held)) this.link.send({ t: 'aim', aim } satisfies ToHost);
  }

  onAim(listener: (aim: Aim) => void): () => void {
    this.aims.add(listener);
    return () => void this.aims.delete(listener);
  }

  async createGame(input: CreateGameInput): Promise<CommandResult> {
    return (await this.call({ method: 'createGame', input }).catch(lost)) as CommandResult;
  }

  async catalog(pack: PackId | null = null): Promise<CatalogInfo> {
    return (await this.call({ method: 'catalog', pack })) as CatalogInfo;
  }

  async getGame(gameId: string): Promise<GameView | null> {
    if (!this.connected) return this.latest?.id === gameId ? this.latest : null;
    return (await this.call({ method: 'getGame', gameId })) as GameView | null;
  }

  async getCurrentGame(): Promise<GameView | null> {
    if (!this.connected) return null;
    return (await this.call({ method: 'getCurrentGame' })) as GameView | null;
  }

  async send(gameId: string, envelope: CommandEnvelope): Promise<CommandResult> {
    return (await this.call({ method: 'send', gameId, envelope }).catch(lost)) as CommandResult;
  }

  /** Carátula en miniatura: las del paquete de canciones solo las tiene la pantalla. */
  async cover(path: string): Promise<string | null> {
    return (await this.call({ method: 'cover', path })) as string | null;
  }

  /** El mando nunca descarga audio: suena en la pantalla. */
  async clipUrl(): Promise<string> {
    return '';
  }

  async songUrl(): Promise<string> {
    return '';
  }

  async soundCheckUrl(): Promise<string> {
    throw new Error('La prueba de sonido se hace en la pantalla.');
  }

  async reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult> {
    return (await this.call({ method: 'reportAnswer', gameId, report }).catch(lost)) as CommandResult;
  }
}

/** Reflejo del disco de la pantalla. Tocarlo pide a la pantalla que suene o pare. */
export class RemotePlayer implements Player {
  private listeners = new Set<() => void>();
  private frames = new Set<(seconds: number) => void>();
  private send: (intent: PlayerIntent) => void = () => undefined;

  constructor(private state: PlayerState) {}

  attach(send: (intent: PlayerIntent) => void): void {
    this.send = send;
  }

  receive(state: PlayerState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
    for (const listener of this.frames) listener(state.second);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getState = () => this.state;

  onFrame(listener: (seconds: number) => void) {
    this.frames.add(listener);
    listener(this.state.second);
    return () => void this.frames.delete(listener);
  }

  levels(target: Uint8Array<ArrayBuffer>) {
    target.fill(0);
  }

  /** La pantalla carga el corte por su cuenta al ver la ronda. */
  load() {}

  async play() {
    this.send({ action: 'play' });
  }

  pause() {
    this.send({ action: 'pause' });
  }

  /** Salir de la ronda en el mando no para la pantalla. */
  stop() {}

  setVolume(volume: number) {
    this.send({ action: 'volume', volume });
  }

  choose(roundId: string, clip: ClipName, play: boolean) {
    this.send({ action: 'choose', roundId, clip, play });
  }
}
