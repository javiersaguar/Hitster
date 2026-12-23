import { ArrowClockwiseIcon, EarIcon, PauseIcon, PlayIcon, WarningIcon } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { usePlayer } from '../audio/useReproductor';
import type { ClipView } from '../contrato/tipos';

/**
 * El disco es el botón de escuchar. El aro tiene un tramo por segundo, así que
 * desde lejos se ve cuánto ha sonado, y la galleta dice qué pasará al pulsar.
 */
export function Disco({ clip, name }: { clip: ClipView; name: string }) {
  const { player, state } = usePlayer();
  const ring = useRef<SVGCircleElement>(null);
  const seconds = clip.durationMs / 1000;

  useEffect(
    () =>
      player.onFrame((at) => {
        if (ring.current) ring.current.style.strokeDashoffset = String(1 - Math.min(1, at / seconds));
      }),
    [player, seconds],
  );

  const playing = state.status === 'playing';
  const spent = clip.status === 'heard' && clip.replaysLeft === 0 && !playing;
  const failed = state.status === 'error';
  const midway = clip.status === 'in_progress' && !playing;
  const [label, Icon] = failed
    ? (['Reintentar', WarningIcon] as const)
    : playing
      ? (['Pausar', PauseIcon] as const)
      : spent
        ? (['Escuchada', EarIcon] as const)
        : midway
          ? (['Seguir', PlayIcon] as const)
          : clip.status === 'heard'
            ? (['Repetir', ArrowClockwiseIcon] as const)
            : (['Escuchar', PlayIcon] as const);
  const left = Math.max(0, Math.ceil(seconds - state.second));

  return (
    <div className="tocadiscos" data-estado={playing ? 'sonando' : failed ? 'fallo' : spent ? 'gastado' : clip.status === 'heard' ? 'repetible' : 'listo'}>
      <span className="aro-rayos" aria-hidden="true" />
      <span className="ondas" aria-hidden="true">
        <i /><i /><i /><i />
      </span>
      <button
        type="button"
        className="disco"
        data-estado={playing ? 'sonando' : failed ? 'fallo' : spent ? 'gastado' : clip.status === 'heard' ? 'repetible' : 'listo'}
        aria-label={`${label}: ${name}`}
        disabled={spent}
        onClick={() => (playing ? player.pause() : void player.play())}
      >
        <span className="disco-surcos" aria-hidden="true" />
        <svg viewBox="0 0 200 200" className="disco-aro" aria-hidden="true">
          <mask id="tramos">
            <circle cx="100" cy="100" r="95" pathLength="100" strokeDasharray="9 1" />
          </mask>
          <g mask="url(#tramos)">
            <circle cx="100" cy="100" r="95" className="aro-fondo" />
            <circle ref={ring} cx="100" cy="100" r="95" pathLength="1" className="aro-oido" />
          </g>
        </svg>
        <span className="disco-galleta">
          {playing ? <b key={left} className="disco-cuenta" data-final={left <= 3 || undefined}>{left}</b> : <Icon weight="fill" aria-hidden />}
          <span>{label}</span>
        </span>
      </button>
      <span className="brazo" aria-hidden="true" />
    </div>
  );
}
