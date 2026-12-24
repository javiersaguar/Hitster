import { useContext, useEffect, useState } from 'react';
import { useClient } from '../componentes/Cliente';
import { HostContext } from '../componentes/Mandos';
import type { GameView } from '../contrato/tipos';
import { music } from './musica';

/** Segundos de cada canción en el popurrí del ganador. */
export const MEDLEY_SECONDS = 10;

/** La parte icónica de la carta que se revela, en bucle, desde que se le da la vuelta. Solo suena en la pantalla grande. */
export function useSolutionMusic(gameId: string, songId: string, delaySeconds: number): void {
  const client = useClient();
  const host = useContext(HostContext);
  useEffect(() => {
    if (!host) return;
    const timer = setTimeout(() => void music.loop({ id: songId, url: () => client.songUrl(gameId, songId) }), delaySeconds * 1_000);
    return () => {
      clearTimeout(timer);
      music.stop();
    };
  }, [client, host, gameId, songId, delaySeconds]);
}

/** Las canciones con las que ha ganado: las que acertó. Si las compró todas, esas. */
export function winningSongs(game: GameView): string[] {
  const { outcome } = game;
  if (outcome?.kind !== 'winner') return [];
  const cards = game.teams.find((team) => team.id === outcome.teamId)!.cards;
  const right = cards.filter(({ source }) => source === 'placement' || source === 'challenge');
  return (right.length ? right : cards).map(({ id }) => id);
}

/** Popurrí de las cartas acertadas por el ganador. Devuelve la carta que suena. */
export function useWinnerMusic(game: GameView): string | null {
  const client = useClient();
  const host = useContext(HostContext);
  const [playing, setPlaying] = useState<string | null>(null);
  const songs = winningSongs(game).join('|');
  useEffect(() => {
    if (!host || !songs) return;
    let alive = true;
    const tracks = songs.split('|').map((id) => ({ id, url: () => client.songUrl(game.id, id) }));
    void music.medley(tracks, MEDLEY_SECONDS, (id) => alive && setPlaying(id));
    return () => {
      alive = false;
      music.stop();
    };
  }, [client, host, game.id, songs]);
  return playing;
}
