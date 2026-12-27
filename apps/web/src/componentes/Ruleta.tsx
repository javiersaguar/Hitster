import { useEffect, useRef } from 'react';
import { sectorAt, spinTo } from '../sorteo';

const SPIN_MS = 4_200;
/** Entre golpes, para que al principio no sea un zumbido. */
const TICK_GAP_MS = 55;
const COLORS = ['var(--violeta)', 'var(--sol)', 'var(--cielo)', 'var(--lima-fondo)'];
const RADIUS = 96;
const HUB = 25;
/** Donde acaba el nombre: la flecha no lo pisa. */
const EDGE = 82;

const point = (degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(RADIUS * Math.cos(angle)).toFixed(3)} ${(RADIUS * Math.sin(angle)).toFixed(3)}`;
};

/** El último sector toca con el primero: si les toca el mismo color, va en claro. */
const colorOf = (i: number, count: number) => (count > 1 && i === count - 1 && i % COLORS.length === 0 ? 'var(--panel)' : COLORS[i % COLORS.length]);

/** Que el nombre quepa a lo largo del radio y a lo ancho del sector. */
const sizeOf = (name: string, count: number) =>
  Math.min(12, (EDGE - HUB - 4) / (name.length * 0.6), count > 2 ? ((2 * Math.PI * 58) / count) * 0.72 : 12);

interface Props {
  names: readonly string[];
  /** Quien va a salir mientras gira; null si está parada. */
  target: number | null;
  /** Quien acaba de salir, señalado hasta la tirada siguiente. */
  winner: string | null;
  label: string;
  disabled: boolean;
  onSpin: () => void;
  onStop: () => void;
  onTick: (last: boolean) => void;
}

/** La ruleta entera es el botón. La flecha está a la derecha: así el nombre que sale se lee en horizontal. */
export function Ruleta({ names, target, winner, label, disabled, onSpin, onStop, onTick }: Props) {
  const wheel = useRef<SVGGElement>(null);
  const actions = useRef({ onStop, onTick });
  actions.current = { onStop, onTick };
  const count = names.length;

  useEffect(() => {
    if (target === null || !wheel.current) return;
    const group = wheel.current;
    const goal = spinTo(target, count, Math.random);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const began = performance.now();
    let sector = 0;
    let ticked = 0;
    let frame = 0;
    const step = (now: number) => {
      const t = still ? 1 : Math.min(1, Math.max(0, now - began) / SPIN_MS);
      const turned = goal * (1 - (1 - t) ** 3.4);
      group.setAttribute('transform', `rotate(${turned})`);
      const next = sectorAt(turned, count);
      if (next !== sector && now - ticked > TICK_GAP_MS) {
        actions.current.onTick(false);
        ticked = now;
      }
      sector = next;
      if (t < 1) return void (frame = requestAnimationFrame(step));
      actions.current.onTick(true);
      actions.current.onStop();
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, count]);

  // Con otros nombres dentro, la ruleta empieza derecha.
  const key = names.join('|');
  useEffect(() => {
    wheel.current?.setAttribute('transform', 'rotate(0)');
  }, [key]);

  return (
    <button type="button" className="ruleta" aria-label={label} aria-disabled={disabled || undefined} onClick={() => !disabled && onSpin()}>
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <circle r="99" fill="var(--tinta)" />
        <g ref={wheel}>
          {count === 0 && <circle r={RADIUS} fill="var(--panel-alto)" />}
          {names.map((name, i) => {
            const sector = 360 / count;
            return (
              <g key={name} className="ruleta-sector" data-fuera={(winner !== null && winner !== name) || undefined}>
                {count === 1 ? (
                  <circle r={RADIUS} fill={colorOf(i, count)} />
                ) : (
                  <path
                    d={`M0 0L${point(i * sector)}A${RADIUS} ${RADIUS} 0 ${sector > 180 ? 1 : 0} 1 ${point((i + 1) * sector)}Z`}
                    fill={colorOf(i, count)}
                    stroke="var(--tinta)"
                    strokeWidth="1"
                  />
                )}
                <text x={EDGE} transform={`rotate(${(i + 0.5) * sector})`} textAnchor="end" dominantBaseline="central" fontSize={sizeOf(name, count)}>
                  {name}
                </text>
              </g>
            );
          })}
        </g>
        <circle r={HUB} fill="var(--tinta)" />
        <circle r={HUB - 3} fill="var(--panel)" />
        <text textAnchor="middle" dominantBaseline="central" fontSize="12">
          Girar
        </text>
        <path className="ruleta-flecha" d="M85 0L100 -8V8Z" />
      </svg>
    </button>
  );
}
