import { useEffect, useSyncExternalStore } from 'react';
import type { GameClient } from '../contrato/cliente';
import type { GameView } from '../contrato/tipos';
import type { GameSession } from '../partida/usePartida';
import { ClipPlayer, type ClipSource, type PlayerState } from './reproductor';

export type ClipName = 'main' | 'hint';

/** Tras este número de fallos seguidos se deja de insistir con el mismo archivo. */
export const DEFINITIVE_FAILURES = 2;

/** Lo que la mesa usa del reproductor. Un mando lo sustituye por uno que suena en el anfitrión. */
export interface Player {
  subscribe: (listener: () => void) => () => void;
  getState: () => PlayerState;
  onFrame: (listener: (seconds: number) => void) => () => void;
  levels: (target: Uint8Array<ArrayBuffer>) => void;
  load: (source: ClipSource) => void;
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  setVolume: (volume: number) => void;
}

let player: Player = new ClipPlayer();

/** Solo al arrancar un mando: no suena, manda sonar al anfitrión. */
export function replacePlayer(next: Player): void {
  player.stop();
  player = next;
}

export const currentPlayer = (): Player => player;

export const usePlayer = () => ({ player, state: useSyncExternalStore(player.subscribe, player.getState) });

/** Qué corte está en el disco. Vive fuera de React para que un mando pueda cambiarlo. */
interface Deck {
  roundId: string | null;
  clip: ClipName;
  /** Empieza a sonar en cuanto el corte esté cargado. */
  play: boolean;
}

let deck: Deck = { roundId: null, clip: 'main', play: false };
const deckListeners = new Set<() => void>();
const subscribeDeck = (listener: () => void) => {
  deckListeners.add(listener);
  return () => void deckListeners.delete(listener);
};
const getDeck = () => deck;

/** Pone un corte en el disco. Lo usan la mesa y lo que pide un mando. */
export function chooseClip(roundId: string, clip: ClipName, play: boolean): void {
  player.pause();
  deck = { roundId, clip, play };
  for (const listener of deckListeners) listener();
}

let forward: ((roundId: string, clip: ClipName, play: boolean) => void) | null = null;
/** Un mando avisa al anfitrión de cada cambio de corte. */
export function forwardClipChoice(next: typeof forward): void {
  forward = next;
}

/**
 * Une el reproductor con el turno: carga el corte elegido, informa al servidor
 * de cada escucha y lo suelta todo cuando el acceso se cierra.
 */
export function useRoundAudio(client: GameClient, game: GameView, send: GameSession['send']) {
  const { round } = game;
  const open = round !== null && (game.phase === 'listening' || game.phase === 'placing');
  const hintOpen = open && !!round.hint?.ref;
  // La pista pasa al disco en cuanto se desbloquea, y vuelve al principio si falla.
  const choice = useSyncExternalStore(subscribeDeck, getDeck);
  const picked = choice.roundId === round?.id ? choice.clip : 'main';
  const clipName: ClipName = picked === 'hint' && hintOpen ? 'hint' : 'main';
  const clip = open ? (clipName === 'hint' ? round.hint : round.main) : null;
  const ref = clip?.ref ?? null;
  const resume = clip?.status === 'in_progress';
  const limitMs = clip?.durationMs;

  useEffect(() => {
    if (!ref) {
      player.stop();
      return;
    }
    player.load({
      ref,
      resume,
      limitMs,
      url: () => client.clipUrl(game.id, ref),
      onStarted: () => void send({ type: 'ReportPlayback', clip: clipName, event: 'started', roundId: round?.id }),
      onCompleted: () => void send({ type: 'ReportPlayback', clip: clipName, event: 'completed', roundId: round?.id }),
      onFailed: (failures, reason) => {
        if (clipName === 'hint' && failures >= DEFINITIVE_FAILURES) void send({ type: 'ReportHintFailure', reason });
      },
    });
    if (choice.play && choice.roundId === round?.id && choice.clip === clipName) {
      deck = { ...choice, play: false };
      void player.play();
    }
  }, [client, game.id, ref, resume, limitMs, clipName, round?.id, send, choice]);

  useEffect(() => () => player.stop(), []);

  return {
    clip,
    clipName,
    /** Pone ese corte en el disco. Con `play` empieza a sonar en cuanto esté listo. */
    selectClip: (name: ClipName, play = false) => {
      if (!round) return;
      chooseClip(round.id, name, play);
      forward?.(round.id, name, play);
    },
  };
}
