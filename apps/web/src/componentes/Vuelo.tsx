import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CardView } from '../contrato/tipos';
import { Carta } from './Carta';

export interface Viaje {
  card: CardView;
  /** Sitio del que sale. Sin él, la carta viene del mazo y se enseña antes en el centro. */
  from: DOMRect | null;
}

const IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
export const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let departure: Viaje | null = null;
/** La pantalla de resultado desaparece al aceptar: deja apuntado de dónde sale la carta. */
export function anotarSalida(viaje: Viaje | null) {
  departure = sinMovimiento() ? null : viaje;
}
export const salidaPendiente = () => departure;

/** Lleva una carta hasta su sitio en la línea de un equipo. Es adorno: el dato ya está en la lista. */
export function Vuelo({ viaje, target, onDone }: { viaje: Viaje; target: () => HTMLElement | null; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useLayoutEffect(() => {
    const el = ref.current!;
    const goal = target();
    if (!goal) {
      done.current();
      return;
    }
    goal.scrollIntoView({ block: 'nearest' });
    const own = el.getBoundingClientRect();
    const at = (box: DOMRect, scale: number) =>
      `translate(${box.left + box.width / 2 - own.width / 2}px, ${box.top + box.height / 2 - own.height / 2}px) scale(${scale})`;
    const end = at(goal.getBoundingClientRect(), 0.3);
    const from = viaje.from;
    const frames: Keyframe[] = from
      ? [
          { transform: at(from, from.width / own.width), opacity: 1, easing: IN_OUT },
          { transform: end, opacity: 1, offset: 0.85 },
          { transform: end, opacity: 0 },
        ]
      : (() => {
          const middle = new DOMRect(innerWidth / 2, innerHeight / 2, 0, 0);
          return [
            { transform: at(middle, 0.95), opacity: 0 },
            { transform: at(middle, 1), opacity: 1, offset: 0.15 },
            { transform: at(middle, 1), opacity: 1, offset: 0.55, easing: IN_OUT },
            { transform: end, opacity: 1, offset: 0.92 },
            { transform: end, opacity: 0 },
          ];
        })();
    const animation = el.animate(frames, { duration: from ? 650 : 1300, fill: 'both' });
    animation.onfinish = () => done.current();
    return () => animation.cancel();
    // Cada viaje se monta con su propia clave.
  }, []);

  return createPortal(
    <div ref={ref} className="vuelo" aria-hidden="true">
      <Carta card={viaje.card} />
    </div>,
    document.body,
  );
}
