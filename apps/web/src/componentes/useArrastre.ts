import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import type { GapRef } from '../contrato/tipos';

interface Options {
  enabled: boolean;
  onHover: (gap: GapRef | null) => void;
  /** null si se suelta fuera de la línea: la carta vuelve al principio. */
  onDrop: (gap: GapRef | null) => void;
}

interface Ghost {
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  width: number;
  height: number;
  /** El dedo está fuera de la línea. */
  away: boolean;
}

const THRESHOLD = 10;
/** Cerca del borde de la línea, lo que falta por ver se acerca solo. */
const EDGE = 52;
const MAX_STEP = 9;

/** Cuánto avanzar la línea si el dedo está junto a uno de sus bordes. */
function scrollNearEdge(x: number, y: number) {
  const line = document.querySelector<HTMLElement>('.linea-pista');
  if (!line) return false;
  const box = line.getBoundingClientRect();
  const vertical = getComputedStyle(line).flexDirection.startsWith('column');
  const [at, from, to] = vertical ? [y, box.top, box.bottom] : [x, box.left, box.right];
  const inside = vertical ? x >= box.left && x <= box.right : y >= box.top && y <= box.bottom;
  if (!inside || at < from || at > to + EDGE) return false;
  const push = at < from + EDGE ? at - from - EDGE : at > to - EDGE ? at - to + EDGE : 0;
  if (!push) return false;
  const step = Math.max(-1, Math.min(1, push / EDGE)) * MAX_STEP;
  const before = vertical ? line.scrollTop : line.scrollLeft;
  line.scrollBy({ [vertical ? 'top' : 'left']: step, behavior: 'instant' });
  return (vertical ? line.scrollTop : line.scrollLeft) !== before;
}

function gapOf(el: HTMLElement): GapRef {
  return {
    leftCardId: el.dataset.left || null,
    rightCardId: el.dataset.right || null,
  };
}

/** El hueco bajo el dedo, o el lado de la carta sobre la que se suelta. */
function gapFromPoint(x: number, y: number): GapRef | null {
  const stack = document.elementsFromPoint(x, y);
  const marked = stack
    .map((el) => (el instanceof HTMLElement ? el.closest<HTMLElement>('[data-hueco]') : null))
    .find((el) => el);
  if (marked) return gapOf(marked);

  const card = stack
    .map((el) => (el instanceof HTMLElement ? el.closest<HTMLElement>('.carta-sitio') : null))
    .find((el) => el);
  const line = card?.closest('.linea-pista') ?? stack
    .map((el) => (el instanceof HTMLElement ? el.closest<HTMLElement>('.linea-pista') : null))
    .find((el) => el);
  if (!line) return null;

  const slots = [...line.querySelectorAll<HTMLElement>('[data-hueco]')];
  if (!slots.length) return null;

  if (card) {
    const box = card.getBoundingClientRect();
    const before = getComputedStyle(line).flexDirection.startsWith('column')
      ? y < box.top + box.height / 2
      : x < box.left + box.width / 2;
    const neighbor = before ? card.previousElementSibling : card.nextElementSibling;
    if (neighbor instanceof HTMLElement && neighbor.dataset.hueco) return gapOf(neighbor);
  }

  const vertical = getComputedStyle(line).flexDirection.startsWith('column');
  let best = slots[0]!;
  let distance = Infinity;
  for (const slot of slots) {
    const box = slot.getBoundingClientRect();
    const center = vertical ? box.top + box.height / 2 : box.left + box.width / 2;
    const next = Math.abs((vertical ? y : x) - center);
    if (next < distance) {
      best = slot;
      distance = next;
    }
  }
  return gapOf(best);
}

/** Fuera de la línea entera, con su título: soltar un poco por encima de las cartas no la quita. */
function outside(x: number, y: number): boolean {
  const box = document.querySelector('.linea')?.getBoundingClientRect();
  return !box || x < box.left || x > box.right || y < box.top || y > box.bottom;
}

/** Safari empieza su propio «arrastrar y soltar» sobre la carta y le quita el puntero. */
const onDragStart = (event: DragEvent<HTMLElement>) => event.preventDefault();

/** Arrastre 1:1 de la carta oculta. El hueco bajo el dedo se abre; al soltar, se elige. */
export function useArrastre({ enabled, onHover, onDrop }: Options) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const start = useRef<{ x: number; y: number; pointer: number; box: DOMRect } | null>(null);
  const moved = useRef(false);
  const finger = useRef({ x: 0, y: 0 });

  const dragging = ghost !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function tick() {
      const { x, y } = finger.current;
      if (scrollNearEdge(x, y)) onHover(gapFromPoint(x, y));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging, onHover]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = {
        x: event.clientX,
        y: event.clientY,
        pointer: event.pointerId,
        box: event.currentTarget.getBoundingClientRect(),
      };
      moved.current = false;
    },
    [enabled],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const origin = start.current;
      if (!origin || origin.pointer !== event.pointerId) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      if (!moved.current && Math.hypot(dx, dy) < THRESHOLD) return;
      moved.current = true;
      finger.current = { x: event.clientX, y: event.clientY };
      setGhost({
        x: event.clientX,
        y: event.clientY,
        grabX: origin.x - origin.box.left,
        grabY: origin.y - origin.box.top,
        width: origin.box.width,
        height: origin.box.height,
        away: outside(event.clientX, event.clientY),
      });
      onHover(gapFromPoint(event.clientX, event.clientY));
    },
    [onHover],
  );

  const finish = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const origin = start.current;
      if (!origin || origin.pointer !== event.pointerId) return;
      start.current = null;
      // Si el sistema corta el gesto, la carta se queda donde estaba.
      const dropped = moved.current && event.type !== 'pointercancel';
      const { clientX: x, clientY: y } = event;
      const gap = dropped ? gapFromPoint(x, y) : null;
      setGhost(null);
      onHover(null);
      if (gap || (dropped && outside(x, y))) onDrop(gap);
      moved.current = false;
    },
    [onDrop, onHover],
  );

  return {
    dragging,
    away: !!ghost?.away,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      onDragStart,
    },
    ghostStyle: ghost
      ? {
          position: 'fixed' as const,
          left: ghost.x - ghost.grabX,
          top: ghost.y - ghost.grabY,
          width: ghost.width,
          height: ghost.height,
          zIndex: 50,
          margin: 0,
          transform: 'rotate(-2deg) scale(1.04)',
        }
      : undefined,
  };
}
