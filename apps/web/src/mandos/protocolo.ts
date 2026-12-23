import type { ClipName } from '../audio/useReproductor';
import type { PlayerState } from '../audio/reproductor';
import type { CatalogInfo, Command, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';

/**
 * Mensajes entre el anfitrión (la tele o el iPad, que tiene la partida y el
 * sonido) y cada mando. Un mando pide; el anfitrión decide, aplica y avisa a todos.
 */

/** Un mando es de toda la mesa o de un equipo concreto. */
export type Seat = { kind: 'table' } | { kind: 'team'; teamId: string };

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
  | { t: 'call'; id: number; call: Call }
  | { t: 'player'; intent: PlayerIntent };

export type ToController =
  | { t: 'welcome'; game: GameView | null; player: PlayerState }
  | { t: 'reply'; id: number; ok: true; value: CallResult }
  | { t: 'reply'; id: number; ok: false; message: string }
  | { t: 'game'; game: GameView }
  | { t: 'player'; state: PlayerState }
  | { t: 'refused'; message: string };

/** Lo que solo decide el equipo en turno (o un mando de toda la mesa). */
const ACTIVE_TEAM: readonly Command['type'][] = ['StartGame', 'StartTurn', 'UnlockHint', 'SubmitPlacement', 'ReplaceCard', 'Reveal', 'Continue', 'AwardSpokenAnswer'];
/** Avisos del reproductor: solo los manda el anfitrión, que es donde suena. */
const HOST_ONLY: readonly Command['type'][] = ['ReportPlayback', 'ReportHintFailure'];

/** null si el mando puede enviar ese comando; si no, el motivo para enseñarlo. */
export function refusal(seat: Seat, command: Command, game: GameView | null): string | null {
  if (HOST_ONLY.includes(command.type)) return 'Eso lo decide la pantalla donde suena la canción.';
  if (seat.kind === 'table') return null;
  if ('teamId' in command) return command.teamId === seat.teamId ? null : 'Ese botón es de otro equipo.';
  if (ACTIVE_TEAM.includes(command.type) && game && game.activeTeamId !== seat.teamId) {
    return 'Ahora decide el equipo en turno.';
  }
  return null;
}

/** El equipo en turno (o la mesa) toca el disco; cualquiera puede bajar el volumen. */
export function playerRefusal(seat: Seat, intent: PlayerIntent, game: GameView | null): string | null {
  if (seat.kind === 'table' || intent.action === 'volume') return null;
  return game && game.activeTeamId === seat.teamId ? null : 'El disco lo toca el equipo en turno.';
}

/** El primer «Mando N» libre: si uno se va y entra otro, no quedan dos con el mismo nombre. */
export function freeName(taken: readonly string[]): string {
  let number = 1;
  while (taken.includes(`Mando ${number}`)) number += 1;
  return `Mando ${number}`;
}
