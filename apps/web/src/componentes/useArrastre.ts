import { useCallback, useRef, useState, type PointerEvent } from 'react';
import type { GapRef } from '../contrato/tipos';

interface Options {
  enabled: boolean;
  onHover: (gap: GapRef | null) => void;
  onDrop: (gap: GapRef) => void;
}

const THRESHOLD = 10;

function gapFromPoint(x: number, y: number): GapRef | null {
  const hit = document
    .elementsFromPoint(x, y)
    .map((el) => (el instanceof HTMLElement ? el.closest<HTMLElement>('[data-hueco]') : null))
    .find((el) => el);
  if (!hit) return null;
  return {
    leftCardId: hit.dataset.left || null,
    rightCardId: hit.dataset.right || null,
  };
}

/** Arrastre 1:1 de la carta oculta. El hueco bajo el dedo se abre; al soltar, se elige. */
export function useArrastre({ enabled, onHover, onDrop }: Options) {
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const moved = useRef(false);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = { x: event.clientX, y: event.clientY, pointer: event.pointerId };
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
      setOffset({ x: dx, y: dy });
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
      setOffset(null);
      onHover(null);
      if (gap) onDrop(gap);
      moved.current = false;
    },
    [onDrop, onHover],
  );

  return {
    dragging: offset !== null,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
    },
    ghostStyle: offset ? { transform: `translate(${offset.x}px, ${offset.y}px) rotate(-2deg) scale(1.04)` } : undefined,
  };
}
