import clsx from 'clsx';
import type { ReactNode } from 'react';
import { coverUrl } from '../caratulas';
import type { CardView } from '../contrato/tipos';

/** Funda de disco: carátula arriba y año, título y artista debajo. */
export function Carta({ card, tone, children }: { card: CardView; tone?: 'acierto' | 'desafio' | 'descarte'; children?: ReactNode }) {
  const cover = coverUrl(card);
  return (
    <article className={clsx('carta', tone && `carta-${tone}`)}>
      {cover ? <img className="carta-funda" src={cover} alt="" /> : <span className="carta-funda carta-funda-vacia" aria-hidden="true" />}
      <b className="carta-anio">{card.year}</b>
      <strong className="carta-titulo">{card.title}</strong>
      <span className="carta-artista">{card.artist}</span>
      {children}
    </article>
  );
}
