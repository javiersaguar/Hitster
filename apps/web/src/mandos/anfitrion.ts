import { chooseClip, currentPlayer } from '../audio/useReproductor';
import type { Aim, GameClient } from '../contrato/cliente';
import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';
import { listen, newRoom, type Link, type Listener } from './enlace';
import type { TeamSetup } from '../equipos';
import { Clock, toMessage, type ClockSource } from '../partida/reloj';
import { deliver, newId } from '../partida/usePartida';
import { acceptAim, freeName, freeTeams, lobbyId, playerRefusal, refusal, rename, seatBadge, type Call, type CallResult, type LobbyTeam, type Seat, type ToController, type ToHost } from './protocolo';

/**
 * Envuelve el cliente de verdad (API, paquete o demo) y avisa de cada partida
 * nueva o cambiada. Así la pantalla del anfitrión se entera de lo que hace un
 * mando, y los mandos de lo que se hace en la pantalla.
 */
export class SharedClient implements GameClient {
  private listeners = new Set<(game: GameView) => void>();
  current: GameView | null = null;

  constructor(private readonly inner: GameClient) {}

  private seen(game: GameView | null): void {
    // Sin repartir todavía no hay nada que enseñar: nadie deja la pantalla en la que está.
    if (!game || game.phase === 'setup') return;
    if (this.current?.id === game.id && game.version < this.current.version) return;
    const changed = this.current?.id !== game.id || this.current.version !== game.version;
    this.current = game;
    if (changed) for (const listener of this.listeners) listener(game);
  }

  private result(result: CommandResult): CommandResult {
    this.seen(result.game);
    return result;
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

  private lastAim: Aim | null = null;
  private aims = new Set<(aim: Aim) => void>();
  /** Lo que se coloca en esta pantalla se cuenta a los mandos. Lo pone el anfitrión. */
  tellAim: (aim: Aim) => void = () => undefined;

  aimed = () => this.lastAim;
  /** Lo pone el anfitrión. */
  clock?: ClockSource;

  aim(aim: Aim): void {
    this.lastAim = aim;
    this.tellAim(aim);
  }

  /** Un mando está colocando: se ve también en esta pantalla. */
  showAim(aim: Aim): void {
    this.lastAim = aim;
    for (const listener of this.aims) listener(aim);
  }

  onAim(listener: (aim: Aim) => void): () => void {
    this.aims.add(listener);
    return () => void this.aims.delete(listener);
  }

  createGame(input: CreateGameInput): Promise<CommandResult> {
    return this.inner.createGame(input);
  }

  catalog(pack?: PackId | null): Promise<CatalogInfo> {
    return this.inner.catalog(pack);
  }

  async getGame(gameId: string): Promise<GameView | null> {
    const game = await this.inner.getGame(gameId);
    this.seen(game);
    return game;
  }

  async getCurrentGame(): Promise<GameView | null> {
    const game = await this.inner.getCurrentGame();
    this.seen(game);
    return game;
  }

  async send(gameId: string, envelope: CommandEnvelope): Promise<CommandResult> {
    const result = this.result(await this.inner.send(gameId, envelope));
    // La partida empieza para todos cuando ya se han repartido las cartas.
    if (result.ok && envelope.command.type === 'StartGame') for (const listener of this.started) listener(gameId);
    return result;
  }

  clipUrl(gameId: string, clipRef: string): Promise<string> {
    return this.inner.clipUrl(gameId, clipRef);
  }

  songUrl(gameId: string, songId: string): Promise<string> {
    return this.inner.songUrl(gameId, songId);
  }

  soundCheckUrl(): Promise<string> {
    return this.inner.soundCheckUrl();
  }

  async reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult> {
    return this.result(await this.inner.reportAnswer(gameId, report));
  }
}

export interface Controller {
  id: number;
  name: string;
  seat: Seat;
  /** Ya ha dicho de quién es. Hasta entonces está eligiendo. */
  seated: boolean;
  /** Habla por internet porque la wifi no deja el canal directo. */
  relayed: boolean;
}

const COVER_SIZE = 240;
/** Un móvil que se bloquea se desconecta y vuelve solo. Mientras, nadie se queda con su equipo. */
const HOLD_MS = 3 * 60_000;

/** Una carátula del paquete reducida, para mandarla al mando sin gastar de más. */
async function miniature(path: string): Promise<string | null> {
  if (!/^\/paquete\/covers\/[\w-]+\.jpg$/.test(path)) return null;
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    const image = await createImageBitmap(await response.blob());
    const canvas = document.createElement('canvas');
    const side = Math.min(image.width, image.height);
    canvas.width = canvas.height = Math.min(side, COVER_SIZE);
    canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}

export interface HostState {
  room: string | null;
  controllers: Controller[];
  error: string | null;
  /** Equipos que esperan en la sala. null si no hay sala o ya se está jugando. */
  lobby: LobbyTeam[] | null;
  /** Equipos sin móvil, por su dibujo: los llevan los móviles que haya. */
  free: number[];
}

/**
 * La pantalla que tiene la partida y el sonido. Abre una sala, acepta mandos,
 * ejecuta lo que piden si su sitio en la mesa lo permite y les cuenta cada cambio.
 */
export class Host {
  private state: HostState = { room: null, controllers: [], error: null, lobby: null, free: [] };
  private teams: TeamSetup[] | null = null;
  private listeners = new Set<() => void>();
  private links = new Map<Link, Controller>();
  private listener: Listener | null = null;
  private next = 1;
  /** El mando que lleva ahora la carta en la mano. */
  private holder: Link | null = null;
  /** Equipos cuyo móvil se ha ido a media partida, por su dibujo. Se les espera un rato. */
  private held = new Map<number, ReturnType<typeof setTimeout>>();

  /** El contador de la mesa. La partida lo pone en marcha mientras se ve en esta pantalla. */
  readonly clock: Clock;

  constructor(private readonly client: SharedClient) {
    const player = currentPlayer();
    this.clock = new Clock({
      game: () => client.current,
      aim: client.aimed,
      sounding: () => player.getState().status === 'playing',
      send: async (command) => {
        const { current } = client;
        if (!current) return false;
        return (await deliver(client, current.id, { commandId: newId(), expectedVersion: current.version, command })).ok;
      },
    });
    client.clock = this.clock;
    this.clock.subscribe(() => this.broadcast({ t: 'clock', clock: toMessage(this.clock.getState()) }));
    client.watch((game) => {
      this.broadcast({ t: 'game', game });
      this.share();
      this.clock.update();
    });
    client.tellAim = (aim) => {
      this.spread(aim);
      this.clock.update();
    };
    player.subscribe(() => {
      this.broadcast({ t: 'player', state: player.getState() });
      this.clock.update();
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getState = () => this.state;

  /** Abre la sala la primera vez. Sigue abierta para que un mando pueda volver. */
  open(): string {
    if (this.state.room) return this.state.room;
    const room = newRoom();
    this.listener = listen(room, (link) => this.add(link), (error) => this.update({ error }));
    this.update({ room, error: null });
    return room;
  }

  /** La ventana del QR está abierta: los mandos que lleguen entran enseguida. */
  attend(attentive: boolean): void {
    this.listener?.attend(attentive);
  }

  /** Abre la sala con estos equipos, los cambia, o la cierra al empezar la partida. */
  setLobby(teams: readonly TeamSetup[] | null): void {
    if (!teams && !this.teams) return;
    // Otra sala: nadie espera a los móviles de la partida anterior.
    if (!this.teams) for (const badge of [...this.held.keys()]) this.release(badge);
    this.teams = teams && teams.map(({ name, badge, headStart, members }) => ({ name, badge, ...(headStart && { headStart }), ...(members && { members }) }));
    for (const controller of this.links.values()) {
      // Al que se le quita el equipo le toca elegir otra vez.
      if (!this.available(controller.seat)) controller.seated = false;
    }
    this.sync();
  }

  /** Ese sitio existe en la sala. Sin sala vale cualquiera: manda la partida. */
  private available(seat: Seat): boolean {
    return !this.teams || seat.kind === 'table' || this.teams.some((team) => lobbyId(team.badge) === seat.teamId);
  }

  close(): void {
    this.listener?.close();
    this.listener = null;
    for (const link of this.links.keys()) link.close();
    this.update({ room: null });
  }

  private update(changes: Partial<HostState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }

  private sync(): void {
    const controllers = [...this.links.values()].map((controller) => ({ ...controller }));
    const lobby = this.teams && this.teams.map((team) => {
      const id = lobbyId(team.badge);
      return { ...team, id, phones: controllers.filter(({ seat, seated }) => seated && seat.kind === 'team' && seat.teamId === id).length };
    });
    const changed = JSON.stringify(lobby) !== JSON.stringify(this.state.lobby);
    this.update({ controllers, ...(changed && { lobby }) });
    if (changed) this.broadcast({ t: 'lobby', teams: lobby });
    this.share();
  }

  /** Reparte los equipos sin móvil entre los que hay, y lo cuenta si ha cambiado. */
  private share(): void {
    const { current } = this.client;
    const seats = [...this.links.values()].filter(({ seated }) => seated).map(({ seat }) => seat);
    const free = freeTeams(this.teams ?? current?.teams ?? [], seats, new Set(this.held.keys()), current);
    if (String(free) === String(this.state.free)) return;
    this.update({ free });
    this.broadcast({ t: 'free', badges: free });
  }

  /** Guarda el equipo de un móvil que se ha ido a media partida, por si vuelve. */
  private hold(controller: Controller): void {
    const badge = controller.seated && !this.teams ? seatBadge(controller.seat, this.client.current) : undefined;
    if (badge === undefined) return;
    clearTimeout(this.held.get(badge));
    this.held.set(badge, setTimeout(() => {
      this.held.delete(badge);
      this.share();
    }, HOLD_MS));
  }

  private release(badge: number | undefined): void {
    if (badge === undefined) return;
    clearTimeout(this.held.get(badge));
    this.held.delete(badge);
  }

  private broadcast(message: ToController): void {
    for (const link of this.links.keys()) link.send(message);
  }

  /** Enseña a los demás dónde va la carta. Por internet solo cuando se suelta, para no gastar de más. */
  private spread(aim: Aim, from: Link | null = null): void {
    this.holder = aim.held ? from : null;
    for (const link of this.links.keys()) {
      if (link !== from && !(link.relayed && aim.held)) link.send({ t: 'aim', aim } satisfies ToController);
    }
  }

  private add(link: Link): void {
    const controller: Controller = { id: this.next++, name: freeName([...this.links.values()].map(({ name }) => name)), seat: { kind: 'table' }, seated: false, relayed: link.relayed };
    this.links.set(link, controller);
    this.sync();
    link.onClose(() => {
      this.links.delete(link);
      this.hold(controller);
      // Se ha ido con la carta en la mano: se queda donde la llevaba.
      const aim = this.client.aimed();
      if (this.holder === link && aim) {
        const settled = { ...aim, held: false };
        this.client.showAim(settled);
        this.spread(settled);
      }
      this.sync();
    });
    link.onMessage((message) => void this.receive(link, controller, message as ToHost));
    link.send({ t: 'welcome', game: this.client.current, player: currentPlayer().getState(), lobby: this.state.lobby, aim: this.client.aimed(), free: this.state.free, clock: toMessage(this.clock.getState()) } satisfies ToController);
  }

  private async receive(link: Link, controller: Controller, message: ToHost): Promise<void> {
    if (message.t === 'hello') {
      controller.seat = message.seat;
      // Puede haber elegido un equipo que se acaba de quitar: entonces sigue eligiendo.
      controller.seated = this.available(message.seat);
      controller.name = message.name.slice(0, 40) || controller.name;
      this.release(seatBadge(message.seat, this.client.current));
      this.sync();
      return;
    }
    if (message.t === 'stand') {
      controller.seated = false;
      return this.sync();
    }
    if (message.t === 'rename') {
      const next = rename(this.teams, controller.seat, String(message.name));
      if (typeof next === 'string') return link.send({ t: 'refused', message: next } satisfies ToController);
      return this.setLobby(next);
    }
    if (message.t === 'aim') {
      const aim = acceptAim(controller.seat, message.aim, this.client.current, this.state.free);
      if (!aim) return;
      this.client.showAim(aim);
      this.spread(aim, link);
      return this.clock.update();
    }
    if (message.t === 'player') {
      const why = playerRefusal(controller.seat, message.intent, this.client.current, this.state.free);
      if (why) return link.send({ t: 'refused', message: why } satisfies ToController);
      const player = currentPlayer();
      const { intent } = message;
      if (intent.action === 'play') await player.play();
      else if (intent.action === 'pause') player.pause();
      else if (intent.action === 'volume') player.setVolume(Math.min(1, Math.max(0, intent.volume)));
      else chooseClip(intent.roundId, intent.clip, intent.play);
      return;
    }
    if (message.t === 'call') {
      try {
        const value = await this.call(controller, message.call);
        link.send({ t: 'reply', id: message.id, ok: true, value } satisfies ToController);
      } catch (error) {
        link.send({ t: 'reply', id: message.id, ok: false, message: error instanceof Error ? error.message : 'Error' } satisfies ToController);
      }
    }
  }

  private async call(controller: Controller, call: Call): Promise<CallResult> {
    const client = this.client;
    switch (call.method) {
      case 'createGame':
        return client.createGame(call.input);
      case 'catalog':
        return client.catalog(call.pack);
      case 'getGame':
        return client.getGame(call.gameId);
      case 'getCurrentGame':
        return client.getCurrentGame();
      case 'cover':
        return miniature(call.path);
      case 'reportAnswer':
        return client.reportAnswer(call.gameId, call.report);
      case 'send': {
        const game = client.current?.id === call.gameId ? client.current : await client.getGame(call.gameId);
        const why = refusal(controller.seat, call.envelope.command, game, this.state.free);
        if (why) return { ok: false, error: { code: 'not_allowed', message: why }, game };
        return client.send(call.gameId, call.envelope);
      }
    }
  }
}
