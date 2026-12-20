import clsx from 'clsx';
import type { CSSProperties, PointerEventHandler } from 'react';

interface Props {
  disabled?: boolean;
  dragging: boolean;
  style?: CSSProperties;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
}

/** Funda boca abajo: es la carta del turno, sin año ni título. */
export function CartaOculta({ disabled, dragging, style, ...pointer }: Props) {
  return (
    <button type="button" className={clsx('carta-oculta', dragging && 'es-arrastrando')} disabled={disabled} style={style} {...pointer} aria-label="Carta del turno. Arrastradla hasta un hueco de la línea.">
      <span className="carta-oculta-disco" aria-hidden="true" />
      <b>¿Qué año es?</b>
      <span>Arrastradla a un hueco</span>
    </button>
  );
}
