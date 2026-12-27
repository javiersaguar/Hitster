import type { Aim } from '../contrato/cliente';
import type { Command, GameView, TeamView } from '../contrato/tipos';

/** El contador tal y como se cuenta a los mandos: sin relojes absolutos, que no coinciden entre aparatos. */
export interface ClockView {
  key: string;
  /** Quien tiene que decidir. */
  teamId: string;
  totalMs: number;
  leftMs: number;
  running: boolean;
}

/** El mismo contador con el momento, en el reloj de este aparato, en que quedaba `leftMs`. */
export interface ClockState extends ClockView {
  at: number;
}

export interface ClockSource {
  subscribe: (listener: () => void) => () => void;
  getState: () => ClockState | null;
}

const now = () => performance.now();

export const leftOf = (clock: ClockState, at = now()): number =>
  Math.max(0, clock.running ? clock.leftMs - (at - clock.at) : clock.leftMs);

/** Lo que se manda a un mando ahora mismo. */
export const toMessage = (clock: ClockState | null): ClockView | null => {
  if (!clock) return null;
  const { key, teamId, totalMs, running } = clock;
  return { key, teamId, totalMs, running, leftMs: leftOf(clock) };
};

/** Un contador que se guarda y avisa. En un mando solo refleja el de la pantalla. */
export class ClockStore implements ClockSource {
  protected state: ClockState | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  receive(view: ClockView | null | undefined): void {
    this.set(view ? { ...view, at: now() } : null);
  }

  protected set(next: ClockState | null): void {
    if (!next && !this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

/** El rival al que se le pregunta ahora: van de uno en uno, desde el siguiente al del turno. */
export function nextRival(game: GameView): TeamView | null {
  const { teams, round } = game;
  if (!round) return null;
  if (round.accepted) return teams.find((team) => team.id === round.accepted) ?? null;
  const at = teams.findIndex((team) => team.id === round.teamId);
  return [...teams.slice(at + 1), ...teams.slice(0, at)].find((team) => round.pendingRivals.includes(team.id)) ?? null;
}

/** Quién está decidiendo contra el reloj, si toca, y de cuánto dispone. */
export function deciding(game: GameView | null): { key: string; teamId: string; totalMs: number } | null {
  const round = game?.round;
  if (!game || !round || round.result) return null;
  const { turnSeconds, challengeSeconds } = game.config;
  const totalMs = (turnSeconds ?? 0) * 1_000;
  // `placing` empieza justo cuando la canción se ha oído entera.
  if (game.phase === 'placing') return totalMs ? { key: round.id, teamId: round.teamId, totalMs } : null;
  const rival = game.phase === 'challenging' ? nextRival(game) : null;
  if (!rival) return null;
  // Quien ha aceptado elige hueco con el tiempo de la ronda; antes, tiene el suyo para decir sí o no.
  if (round.accepted) return totalMs ? { key: `${round.id}/${rival.id}`, teamId: rival.id, totalMs } : null;
  return challengeSeconds ? { key: `${round.id}/${rival.id}/decide`, teamId: rival.id, totalMs: challengeSeconds * 1_000 } : null;
}

/** Lo que se decide solo al llegar a cero: la carta donde esté puesta, o nada si no lo está. */
export function verdict(game: GameView, aim: Aim | null, teamId: string): Command {
  const round = game.round!;
  const gap = aim?.roundId === round.id && aim.teamId === teamId && aim.placing ? aim.gap : null;
  if (game.phase === 'challenging') {
    if (round.accepted !== teamId) return { type: 'PassChallenge', teamId };
    return gap ? { type: 'Challenge', teamId, gap } : { type: 'PassChallenge', teamId, forfeit: true };
  }
  return gap ? { type: 'SubmitPlacement', gap, answer: { artist: '', title: '' } } : { type: 'TimeOut', roundId: round.id };
}

interface Table {
  game: () => GameView | null;
  aim: () => Aim | null;
  /** Suena la canción: mientras, el tiempo no corre. */
  sounding: () => boolean;
  /** Devuelve si se ha aceptado. */
  send: (command: Command) => Promise<boolean>;
}

/** Si la decisión no entra a la primera, por cruzarse con la de un mando, se vuelve a mirar. */
const RETRY_MS = 400;

/**
 * El contador de la mesa. Solo corre en la pantalla que tiene la partida, que es
 * también la que decide al llegar a cero; los mandos lo reflejan.
 */
export class Clock extends ClockStore {
  private gameId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Tiempo que quedaba al dejar de ver la partida: salir y volver no regala otro entero. */
  private saved = new Map<string, number>();
  private roundId: string | null = null;
  private sending = false;

  constructor(private readonly table: Table) {
    super();
  }

  /** La partida se está viendo en esta pantalla. Devuelve cómo dejar de contar. */
  start(gameId: string): () => void {
    this.gameId = gameId;
    document.addEventListener('visibilitychange', this.update);
    this.update();
    return () => {
      this.gameId = null;
      document.removeEventListener('visibilitychange', this.update);
      this.update();
    };
  }

  update = (): void => {
    const game = this.table.game();
    const target = this.gameId && game?.id === this.gameId ? deciding(game) : null;
    const { state } = this;
    if (state && state.key !== target?.key) this.saved.set(state.key, leftOf(state));
    const roundId = game?.round?.id ?? null;
    if (roundId !== this.roundId) {
      this.saved.clear();
      this.roundId = roundId;
    }
    if (!target) {
      clearTimeout(this.timer);
      return this.set(null);
    }
    const running = !this.table.sounding() && !document.hidden;
    if (state?.key === target.key && state.running === running) return;
    const leftMs = state?.key === target.key ? leftOf(state) : (this.saved.get(target.key) ?? target.totalMs);
    this.set({ ...target, leftMs, running, at: now() });
    this.plan();
  };

  private plan(wait = 0): void {
    clearTimeout(this.timer);
    if (!this.state?.running) return;
    this.timer = setTimeout(() => void this.expire(), Math.max(wait, leftOf(this.state)));
  }

  private async expire(): Promise<void> {
    const { state } = this;
    const game = this.table.game();
    if (!state?.running || !game || this.sending) return;
    // Los temporizadores pueden adelantarse un poco.
    if (leftOf(state) > 0) return this.plan();
    this.sending = true;
    const command = verdict(game, this.table.aim(), state.teamId);
    let done = await this.table.send(command).catch(() => false);
    // El hueco puede haber dejado de valer: entonces cuenta como no haberlo elegido.
    if (!done && command.type === 'Challenge' && this.state?.key === state.key) {
      done = await this.table.send({ type: 'PassChallenge', teamId: state.teamId, forfeit: true }).catch(() => false);
    }
    this.sending = false;
    if (this.state?.key === state.key) this.plan(RETRY_MS);
  }
}
