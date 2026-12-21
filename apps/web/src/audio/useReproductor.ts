import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { GameClient } from '../contrato/cliente';
import type { GameView } from '../contrato/tipos';
import type { GameSession } from '../partida/usePartida';
import { ClipPlayer } from './reproductor';

export type ClipName = 'main' | 'hint';

/** Tras este número de fallos seguidos se deja de insistir con el mismo archivo. */
export const DEFINITIVE_FAILURES = 2;

const player = new ClipPlayer();
export const usePlayer = () => ({ player, state: useSyncExternalStore(player.subscribe, player.getState) });

/**
 * Une el reproductor con el turno: carga el corte elegido, informa al servidor
 * de cada escucha y lo suelta todo cuando el acceso se cierra.
 */
export function useRoundAudio(client: GameClient, game: GameView, send: GameSession['send']) {
  const { round } = game;
  const open = round !== null && (game.phase === 'listening' || game.phase === 'placing');
  const hintOpen = open && !!round.hint?.ref;
  // La pista pasa al disco en cuanto se desbloquea, y vuelve al principio si falla.
  const [choice, setChoice] = useState<{ roundId: string; clip: ClipName } | null>(null);
  const picked = choice && choice.roundId === round?.id ? choice.clip : 'main';
  const clipName: ClipName = picked === 'hint' && hintOpen ? 'hint' : 'main';
  const clip = open ? (clipName === 'hint' ? round.hint : round.main) : null;
  const ref = clip?.ref ?? null;
  const resume = clip?.status === 'in_progress';
  const limitMs = clip?.durationMs;
  const playOnLoad = useRef(false);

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
    if (playOnLoad.current) {
      playOnLoad.current = false;
      void player.play();
    }
  }, [client, game.id, ref, resume, limitMs, clipName, round?.id, send]);

  useEffect(() => () => player.stop(), []);

  return {
    clip,
    clipName,
    /** Pone ese corte en el disco. Con `play` empieza a sonar en cuanto esté listo. */
    selectClip: (name: ClipName, play = false) => {
      if (!round) return;
      player.pause();
      playOnLoad.current = play;
      setChoice({ roundId: round.id, clip: name });
    },
  };
}
