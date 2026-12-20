import type { CSSProperties } from 'react';
import { badgeColor, BADGES } from '../marca';

const INK = '#2d2960';

/** Dibujos del distintivo, dentro de un círculo de radio 48 centrado en 50. */
const designs = [
  <><circle cx="50" cy="50" r="36" fill={INK} /><circle cx="50" cy="50" r="24" fill="currentColor" /></>,
  <path d="M50 2a48 48 0 0 1 0 96Z" fill={INK} />,
  <path d="M0 20h100v12H0zM0 44h100v12H0zM0 68h100v12H0z" fill={INK} />,
  <path d="M50 0h50v50H50zM0 50h50v50H0z" fill={INK} />,
  <g fill={INK}><circle cx="50" cy="22" r="13" /><circle cx="78" cy="50" r="13" /><circle cx="50" cy="78" r="13" /><circle cx="22" cy="50" r="13" /></g>,
  <path d="M0 62 62 0h38L0 100z" fill={INK} />,
  <g fill={INK}>{[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} cx="50" cy="18" r="8" transform={`rotate(${a} 50 50)`} />)}</g>,
  <path d="M50 8 88 74H12z" fill={INK} />,
];

/** La galleta es la etiqueta central de un disco. Aquí identifica al equipo. */
export function Galleta({ badge, className }: { badge: number; className?: string }) {
  const index = badge % BADGES.length;
  return (
    <svg
      viewBox="0 0 100 100"
      className={`galleta ${className ?? ''}`}
      style={{ color: badgeColor(badge) } as CSSProperties}
      aria-hidden="true"
    >
      <clipPath id={`galleta-${index}`}>
        <circle cx="50" cy="50" r="48" />
      </clipPath>
      <g clipPath={`url(#galleta-${index})`}>
        <rect width="100" height="100" fill="currentColor" />
        {designs[index]}
      </g>
      {/* El borde cierra la forma cuando la tinta del dibujo cae sobre el fondo. */}
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="4" />
      <circle cx="50" cy="50" r="11" fill="currentColor" />
      <circle cx="50" cy="50" r="6" fill={INK} />
    </svg>
  );
}
