import type { CardView, GapRef } from './tipos';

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

export function gapKey(gap: GapRef): string {
  return `${gap.leftCardId ?? 'inicio'}|${gap.rightCardId ?? 'final'}`;
}

/** «Antes de 1984», «Entre 1984 y 1991», «Después de 2003». */
export function gapLabel(cards: readonly CardView[], gap: GapRef): string {
  const left = cards.find((c) => c.id === gap.leftCardId);
  const right = cards.find((c) => c.id === gap.rightCardId);
  if (left && right) return left.year === right.year ? `Entre las dos de ${left.year}` : `Entre ${left.year} y ${right.year}`;
  if (right) return `Antes de ${right.year}`;
  if (left) return `Después de ${left.year}`;
  return 'En la línea vacía';
}

export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
