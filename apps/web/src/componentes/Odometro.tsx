import type { CSSProperties } from 'react';

/**
 * El año rueda como en un marcador antiguo y la última cifra es la que más
 * tarda. Con movimiento reducido sale ya parado.
 */
export function Odometro({ value }: { value: number }) {
  return (
    <>
      <span className="solo-lector">{value}</span>
      <span className="odometro" aria-hidden="true">
        {[...String(value)].map((digit, i) => {
          const turns = 7 + i * 5;
          return (
            <span key={i} className="odometro-cifra">
              <span style={{ '--vueltas': turns, '--i': i } as CSSProperties}>
                {Array.from({ length: turns + 1 }, (_, k) => (
                  <i key={k}>{(((Number(digit) - turns + k) % 10) + 10) % 10}</i>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </>
  );
}
