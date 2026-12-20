import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { CardView } from '../contrato/tipos';

/** Funda con el año en primer plano. */
export function Carta({ card, tone, children }: { card: CardView; tone?: 'acierto' | 'desafio' | 'descarte'; children?: ReactNode }) {
  return (
    <article className={clsx('carta', tone && `carta-${tone}`)}>
      <b className="carta-anio">{card.year}</b>
      <strong className="carta-titulo">{card.title}</strong>
      <span className="carta-artista">{card.artist}</span>
      {children}
    </article>
  );
}
