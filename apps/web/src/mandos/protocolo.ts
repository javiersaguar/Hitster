import type { ClipName } from '../audio/useReproductor';
import type { PlayerState } from '../audio/reproductor';
import { MAX_NAME, nameProblem, type TeamSetup } from '../equipos';
import type { Aim } from '../contrato/cliente';
import type { ClockView } from '../partida/reloj';
import { gapsOf, sameGap } from '../contrato/huecos';
import type { CatalogInfo, Command, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';

/**
 * Mensajes entre el anfitrión (la tele o el iPad, que tiene la partida y el
 * sonido) y cada mando. Un mando pide; el anfitrión decide, aplica y avisa a todos.
 */

/** Un mando es de toda la mesa o de un equipo concreto. */
export type Seat = { kind: 'table' } | { kind: 'team'; teamId: string };

/**
 * Un equipo de la sala, antes de que haya partida. Su sitio va con el dibujo: así
 * los móviles lo conservan aunque se añadan o se quiten equipos.
 */
export interface LobbyTeam extends TeamSetup {
  id: string;
  /** Móviles que ya lo han elegido. */
  phones: number;
}

const LOBBY = 'sala-';
export const lobbyId = (badge: number) => `${LOBBY}${badge}`;

/** El dibujo del equipo de ese sitio, que es el mismo en la sala y en la partida. */
export function seatBadge(seat: Seat, game: GameView | null): number | undefined {
  if (seat.kind === 'table') return undefined;
  return seat.teamId.startsWith(LOBBY) ? Number(seat.teamId.slice(LOBBY.length)) : game?.teams.find((team) => team.id === seat.teamId)?.badge;
}

/**
 * Los equipos sin móvil, por su dibujo: los llevan los móviles que haya. Así con uno
 * solo se juega entero. `held` son los que acaban de perder el suyo y se les espera.
 * Si hay un móvil de toda la mesa, ese ya los lleva.
 */
export function freeTeams(teams: readonly { badge: number }[], seats: readonly Seat[], held: ReadonlySet<number>, game: GameView | null): number[] {
  if (seats.some((seat) => seat.kind === 'table')) return [];
  const led = new Set(seats.map((seat) => seatBadge(seat, game)));
  return teams.map(({ badge }) => badge).filter((badge) => !led.has(badge) && !held.has(badge));
}

/** Si ese mando decide por ese equipo: porque es el suyo o porque no tiene móvil. */
export function leads(seat: Seat, teamId: string | null | undefined, teams: readonly { id: string; badge: number }[], free: readonly number[]): boolean {
  if (seat.kind === 'table' || seat.teamId === teamId) return true;
  return teams.some((team) => team.id === teamId && free.includes(team.badge));
}

/**
 * El sitio de un mando al abrirse la sala o al empezar la partida: el equipo con
 * su mismo dibujo. null si ese equipo ya no está y hay que volver a elegir.
 */
export function reseat(seat: Seat, lobby: readonly LobbyTeam[] | null, game: GameView | null): Seat | null {
  if (seat.kind === 'table') return seat;
  const teams = lobby ?? game?.teams ?? [];
  if (!teams.length || teams.some((team) => team.id === seat.teamId)) return seat;
  const badge = seatBadge(seat, game);
  const same = teams.find((team) => team.badge === badge);
  return same ? { kind: 'team', teamId: same.id } : null;
}

/** Cambia el nombre del equipo de ese mando. Devuelve los equipos nuevos o el motivo para no hacerlo. */
export function rename(teams: readonly TeamSetup[] | null, seat: Seat, name: string): TeamSetup[] | string {
  if (!teams) return 'La partida ya ha empezado: el nombre no se puede cambiar.';
  const index = teams.findIndex((team) => seat.kind === 'team' && lobbyId(team.badge) === seat.teamId);
  if (index < 0) return 'Elegid antes un equipo.';
  const next = teams.map((team, i) => (i === index ? { ...team, name: name.trim().slice(0, MAX_NAME) } : team));
  return nameProblem(next, index) ?? next;
}

/** Lo que el anfitrión ejecuta por un mando con su cliente de verdad. */
export type Call =
  | { method: 'createGame'; input: CreateGameInput }
  | { method: 'catalog'; pack?: PackId | null }
  | { method: 'getGame'; gameId: string }
  | { method: 'getCurrentGame' }
  | { method: 'send'; gameId: string; envelope: CommandEnvelope }
  | { method: 'cover'; path: string }
  | { method: 'reportAnswer'; gameId: string; report: { roundId: string; field: 'artist' | 'title' } };

export type CallResult = CommandResult | CatalogInfo | GameView | string | null;

/** Un mando toca el disco del anfitrión. */
export type PlayerIntent =
  | { action: 'play' }
  | { action: 'pause' }
  | { action: 'volume'; volume: number }
  | { action: 'choose'; roundId: string; clip: ClipName; play: boolean };

export type ToHost =
  | { t: 'hello'; seat: Seat; name: string }
  | { t: 'rename'; name: string }
  /** Está eligiendo otro sitio. */
  | { t: 'stand' }
  | { t: 'call'; id: number; call: Call }
  | { t: 'player'; intent: PlayerIntent }
  | { t: 'aim'; aim: Aim };

export type ToController =
  | { t: 'welcome'; game: GameView | null; player: PlayerState; lobby?: LobbyTeam[] | null; aim?: Aim | null; free?: number[]; clock?: ClockView | null }
  | { t: 'lobby'; teams: LobbyTeam[] | null }
  | { t: 'reply'; id: number; ok: true; value: CallResult }
  | { t: 'reply'; id: number; ok: false; message: string }
  | { t: 'game'; game: GameView }
  | { t: 'player'; state: PlayerState }
  | { t: 'aim'; aim: Aim }
  /** Equipos sin móvil, que lleva también este mando. */
  | { t: 'free'; badges: number[] }
  /** El contador arranca, se para o desaparece. */
  | { t: 'clock'; clock: ClockView | null }
  | { t: 'refused'; message: string };

/** Lo que solo decide quien lleva el equipo en turno. Repartir no: el turno se sortea al crear la partida, y la crea cualquiera. */
const ACTIVE_TEAM: readonly Command['type'][] = ['StartTurn', 'UnlockHint', 'UnlockClue', 'SubmitPlacement', 'ReplaceCard', 'Reveal', 'Continue', 'AwardSpokenAnswer'];
/** Avisos del reproductor y del contador: solo los manda el anfitrión, que es donde suena y se cuenta. */
const HOST_ONLY: readonly Command['type'][] = ['ReportPlayback', 'ReportHintFailure', 'TimeOut'];

/** null si el mando puede enviar ese comando; si no, el motivo para enseñarlo. */
export function refusal(seat: Seat, command: Command, game: GameView | null, free: readonly number[] = []): string | null {
  if (HOST_ONLY.includes(command.type)) return 'Eso lo decide la pantalla donde suena la canción.';
  // Acabada la partida ya no hay turno: cualquiera la lleva a la pantalla final.
  if (command.type === 'Continue' && game?.phase === 'finished') return null;
  const teams = game?.teams ?? [];
  if ('teamId' in command) return leads(seat, command.teamId, teams, free) ? null : 'Ese botón es de otro equipo.';
  if (ACTIVE_TEAM.includes(command.type) && game && !leads(seat, game.activeTeamId, teams, free)) {
    return 'Ahora decide el equipo en turno.';
  }
  return null;
}

/** Quien lleva el equipo en turno toca el disco; cualquiera puede bajar el volumen. */
export function playerRefusal(seat: Seat, intent: PlayerIntent, game: GameView | null, free: readonly number[] = []): string | null {
  if (seat.kind === 'table' || intent.action === 'volume') return null;
  return game && leads(seat, game.activeTeamId, game.teams ?? [], free) ? null : 'El disco lo toca el equipo en turno.';
}

/** Un mando solo enseña la carta que le toca colocar, y en un hueco que exista. null si no vale. */
export function acceptAim(seat: Seat, aim: Aim, game: GameView | null, free: readonly number[] = []): Aim | null {
  const round = game?.round;
  if (!round || round.result || round.id !== aim.roundId) return null;
  if (!leads(seat, aim.teamId, game.teams, free)) return null;
  const placing = game.phase === 'challenging' ? round.pendingRivals.includes(aim.teamId) : aim.teamId === round.teamId && !round.placement;
  if (!placing) return null;
  // Un rival coloca su carta en la línea del equipo en turno.
  const cards = game.teams.find((team) => team.id === round.teamId)?.cards ?? [];
  const gap = gapsOf(cards).find((free) => sameGap(free, aim.gap)) ?? null;
  return { roundId: round.id, teamId: aim.teamId, placing: !!aim.placing, gap, held: !!aim.held && !!gap };
}

/** El primer «Mando N» libre: si uno se va y entra otro, no quedan dos con el mismo nombre. */
export function freeName(taken: readonly string[]): string {
  let number = 1;
  while (taken.includes(`Mando ${number}`)) number += 1;
  return `Mando ${number}`;
}
