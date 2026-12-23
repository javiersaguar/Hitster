import { useEffect, useRef } from 'react';
import { usePlayer } from '../audio/useReproductor';

const BARS = 28;
const REST = 0.14;

/** Barras al fondo del escenario que siguen el espectro mientras suena el fragmento. */
export function Ecualizador() {
  const { player, state } = usePlayer();
  const root = useRef<HTMLDivElement>(null);
  const playing = state.status === 'playing';

  useEffect(() => {
    const bars = [...root.current!.querySelectorAll('i')];
    const rest = () => bars.forEach((bar, i) => (bar.style.transform = `scaleY(${REST + ((i * 37) % 11) / 100})`));
    if (!playing) return rest();
    const bins = new Uint8Array(new ArrayBuffer(32));
    let frame = requestAnimationFrame(function draw(now) {
      player.levels(bins);
      // En un mando no hay espectro que leer: las barras bailan solas.
      const blind = !bins.some(Boolean);
      bars.forEach((bar, i) => {
        // Los graves, en el centro. Hacia los lados, los agudos.
        const level = blind
          ? 0.35 + 0.3 * Math.sin(now / 210 + i * 0.8) * Math.sin(now / 370 + i * 1.7)
          : Math.sqrt(bins[Math.floor(Math.abs(i - (BARS - 1) / 2)) + 1]! / 255);
        bar.style.transform = `scaleY(${Math.max(REST, level)})`;
      });
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, playing]);

  return (
    <div ref={root} className="ecualizador" data-suena={playing || undefined} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
