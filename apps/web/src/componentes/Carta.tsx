import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { CardView } from '../contrato/tipos';
import { Funda } from './Funda';

/** Funda de disco: carátula arriba y año, título y artista debajo. */
export function Carta({ card, tone, children }: { card: CardView; tone?: 'acierto' | 'desafio' | 'descarte'; children?: ReactNode }) {
  return (
    <article className={clsx('carta', tone && `carta-${tone}`)}>
      <Funda card={card} className="carta-funda" empty />
      <b className="carta-anio">{card.year}</b>
      <strong className="carta-titulo">{card.title}</strong>
      <span className="carta-artista">{card.artist}</span>
      {children}
    </article>
  );
}
