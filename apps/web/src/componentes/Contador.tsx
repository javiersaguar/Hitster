import { TimerIcon } from '@phosphor-icons/react';
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { music } from '../audio/musica';
import type { TeamView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { leftOf, type ClockState } from '../partida/reloj';
import { useClient } from './Cliente';
import { HostContext } from './Mandos';

/** Desde aquí suena el tictac y laten los bordes. */
const URGENT_SECONDS = 10;
/** En los contadores que ya son así de cortos, solo la mitad final. */
const urgentFrom = (clock: ClockState) => (clock.totalMs > URGENT_SECONDS * 1_000 ? URGENT_SECONDS : URGENT_SECONDS / 2);
/** Los golpes finales suenan más agudos. */
const LAST_TICKS = 3;

const never = () => () => undefined;
const nothing = () => null;

/** El contador y los segundos enteros que le quedan, al día. */
function useCountdown(): { clock: ClockState; seconds: number } | null {
  const { clock: source } = useClient();
  const clock = useSyncExternalStore(source?.subscribe ?? never, source?.getState ?? nothing);
  const [, repaint] = useState(0);
  const left = clock ? leftOf(clock) : 0;
  const seconds = Math.ceil(left / 1_000);
  useEffect(() => {
    if (!clock?.running || seconds <= 0) return;
    // Se despierta justo al cambiar de segundo.
    const timer = setTimeout(() => repaint((n) => n + 1), left - (seconds - 1) * 1_000 + 5);
    return () => clearTimeout(timer);
  });
  return clock && { clock, seconds };
}

const reading = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Lo que queda para decidir. Se ve en la pantalla grande y en todos los mandos. */
export function Contador({ teams }: { teams: readonly TeamView[] }) {
  const host = useContext(HostContext);
  const countdown = useCountdown();
  const ticked = useRef('');
  const urgent = !!countdown && countdown.seconds <= urgentFrom(countdown.clock);
  const running = !!countdown?.clock.running;
  const seconds = countdown?.seconds ?? 0;
  const key = countdown?.clock.key;

  // El tictac sale solo por la pantalla que tiene el sonido.
  useEffect(() => {
    const beat = `${key}/${seconds}`;
    if (!host || !urgent || !running || seconds <= 0 || ticked.current === beat) return;
    ticked.current = beat;
    music.tick(seconds <= LAST_TICKS);
  }, [host, urgent, running, seconds, key]);

  if (!countdown) return null;
  const { clock } = countdown;
  const team = teams.find(({ id }) => id === clock.teamId);
  const style = { '--equipo': team && badgeColor(team.badge), '--queda': (seconds * 1_000) / clock.totalMs } as CSSProperties;
  return (
    <div className="contador" role="timer" aria-label={`Tiempo de ${team?.name}`} data-urge={urgent || undefined} data-pausa={!running || undefined} style={style}>
      <TimerIcon weight="fill" aria-hidden />
      <b>{reading(seconds)}</b>
      <span className="contador-barra" aria-hidden="true" />
      <span className="solo-lector" role="status">{urgent ? `Quedan ${urgentFrom(clock)} segundos o menos` : ''}</span>
    </div>
  );
}

/** Los bordes de la pantalla se encienden en rojo mientras se acaba el tiempo. */
export function BordeUrgente() {
  const countdown = useCountdown();
  if (!countdown?.clock.running || countdown.seconds > urgentFrom(countdown.clock)) return null;
  return <div className="borde-urgente" aria-hidden="true" />;
}
