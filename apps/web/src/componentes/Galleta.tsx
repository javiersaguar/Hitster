import type { CSSProperties } from 'react';
import { badgeColor, badgeIcon } from '../marca';

/** Distintivo del equipo: su dibujo sobre un círculo de su color. */
export function Galleta({ badge, className }: { badge: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={`galleta ${className ?? ''}`}
      style={{ color: badgeColor(badge) } as CSSProperties}
      aria-hidden="true"
    >
      <circle cx="50" cy="50" r="48" fill="currentColor" />
      <circle cx="50" cy="50" r="46.5" fill="none" stroke="var(--tinta)" strokeOpacity="0.18" strokeWidth="3" />
      <image href={badgeIcon(badge)} x="9" y="9" width="82" height="82" />
    </svg>
  );
}
