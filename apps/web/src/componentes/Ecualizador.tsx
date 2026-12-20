import { useEffect, useRef } from 'react';
import { usePlayer } from '../audio/useReproductor';

const BARS = 8;

/** Barras que siguen el espectro mientras suena el fragmento. */
export function Ecualizador() {
  const { player, state } = usePlayer();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bars = root.current?.querySelectorAll('i');
    if (!bars) return;
    const bins = new Uint8Array(new ArrayBuffer(32));
    let frame = 0;
    const draw = () => {
      player.levels(bins);
      bars.forEach((bar, i) => {
        const value = state.status === 'playing' ? Math.max(0.18, bins[i + 2]! / 255) : 0.18;
        bar.style.transform = `scaleY(${value})`;
      });
      if (state.status === 'playing') frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [player, state.status]);

  return (
    <div ref={root} className="ecualizador" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}
