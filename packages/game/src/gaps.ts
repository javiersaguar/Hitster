import type { CardView, GapRef } from '@hitster/contracts';

/** Todos los huecos de una línea, de izquierda a derecha. */
export function gapsOf(cards: readonly CardView[]): GapRef[] {
  return Array.from({ length: cards.length + 1 }, (_, i) => ({
    leftCardId: cards[i - 1]?.id ?? null,
    rightCardId: cards[i]?.id ?? null,
  }));
}

export function sameGap(a: GapRef | null | undefined, b: GapRef | null | undefined): boolean {
  return !!a && !!b && a.leftCardId === b.leftCardId && a.rightCardId === b.rightCardId;
}
