import { useCallback, useRef, useState, type PointerEvent } from 'react';
import type { GapRef } from '../contrato/tipos';

interface Options {
  enabled: boolean;
  onHover: (gap: GapRef | null) => void;
  onDrop: (gap: GapRef) => void;
}

interface Ghost {
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  width: number;
  height: number;
}

const THRESHOLD = 10;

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

/** Arrastre 1:1 de la carta oculta. El hueco bajo el dedo se abre; al soltar, se elige. */
export function useArrastre({ enabled, onHover, onDrop }: Options) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const start = useRef<{ x: number; y: number; pointer: number; box: DOMRect } | null>(null);
  const moved = useRef(false);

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
      setGhost({
        x: event.clientX,
        y: event.clientY,
        grabX: origin.x - origin.box.left,
        grabY: origin.y - origin.box.top,
        width: origin.box.width,
        height: origin.box.height,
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
      const gap = moved.current ? gapFromPoint(event.clientX, event.clientY) : null;
      setGhost(null);
      onHover(null);
      if (gap) onDrop(gap);
      moved.current = false;
    },
    [onDrop, onHover],
  );

  return {
    dragging: ghost !== null,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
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
