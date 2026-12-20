import type { CSSProperties } from 'react';

/** Confeti de un acierto o de la victoria. Con movimiento reducido no se pinta. */
export function Confeti({ tone = 'fiesta' }: { tone?: 'fiesta' | 'acierto' }) {
  return (
    <div className="confeti" data-tono={tone} aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <i key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}
