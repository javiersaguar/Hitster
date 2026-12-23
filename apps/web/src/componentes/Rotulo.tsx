import type { CSSProperties } from 'react';

/**
 * Letras de cartel que caen una a una. Es solo el dibujo: quien lo usa pone al
 * lado el texto para el lector de pantalla.
 */
export function Rotulo({ text, className = '' }: { text: string; className?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  // La palabra más larga, o media frase si va en dos líneas, decide el tamaño.
  const fit = Math.max(4, Math.ceil(text.length / 2), ...words.map((word) => [...word].length));
  let index = 0;
  return (
    <span className={`rotulo ${className}`} aria-hidden="true" style={{ '--letras': fit } as CSSProperties}>
      {words.map((word, w) => (
        <span key={w} className="rotulo-palabra">
          {[...word].map((letter, i) => (
            <span key={i} style={{ '--i': index++ } as CSSProperties}>
              <span>{letter}</span>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** Rayos de cartel de concierto, detrás de lo que haya en el mismo bloque. */
export const Rayos = () => <span className="rayos" aria-hidden="true" />;

/** Haces de luz del escenario. */
export const Focos = () => (
  <span className="focos" aria-hidden="true">
    <i /><i /><i />
  </span>
);
