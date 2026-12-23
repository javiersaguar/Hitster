import clsx from 'clsx';
import { createPortal } from 'react-dom';
import type { CSSProperties, PointerEventHandler } from 'react';
import { Galleta } from './Galleta';

interface Props {
  disabled?: boolean;
  /** Ya está en un hueco de la línea: más pequeña y se puede volver a mover. */
  placed?: boolean;
  dragging: boolean;
  style?: CSSProperties;
  onPointerDown: PointerEventHandler<HTMLElement>;
  onPointerMove: PointerEventHandler<HTMLElement>;
  onPointerUp: PointerEventHandler<HTMLElement>;
  onPointerCancel: PointerEventHandler<HTMLElement>;
}

function Cara({ dragging, placed }: { dragging?: boolean; placed?: boolean }) {
  return (
    <>
      <span className="carta-oculta-disco" aria-hidden="true" />
      <span className="carta-oculta-dorso" aria-hidden="true">?</span>
      <b>¿Qué año es?</b>
      <span>{dragging ? 'Soltadla entre dos cartas' : placed ? 'Arrastradla para moverla' : 'Arrastradla a la línea'}</span>
    </>
  );
}

/** La carta boca abajo donde la ha puesto un equipo, con su dibujo. Aquí no se toca. */
export function CartaPuesta({ team }: { team: { badge: number; name: string } }) {
  return (
    <span className="carta-oculta es-colocada es-puesta" aria-hidden="true">
      <span className="carta-oculta-dorso">?</span>
      <Galleta badge={team.badge} />
      <b>{team.name}</b>
    </span>
  );
}

/** Funda boca abajo: es la carta del turno, sin año ni título. */
export function CartaOculta({ disabled, placed, dragging, style, ...pointer }: Props) {
  // Ya colocada vive dentro del hueco elegido: es solo un asa para el ratón y el dedo.
  // Con el teclado se cambia de hueco con las flechas.
  const face = placed ? (
    <span className={clsx('carta-oculta', 'es-colocada', dragging && 'es-origen')} aria-hidden="true" {...(disabled ? {} : pointer)}>
      <Cara placed />
    </span>
  ) : (
    <button
      type="button"
      className={clsx('carta-oculta', dragging && 'es-origen')}
      disabled={disabled}
      aria-hidden={dragging || undefined}
      {...pointer}
    >
      <Cara />
    </button>
  );
  return (
    <>
      {face}
      {dragging &&
        style &&
        createPortal(
          <div className="carta-oculta es-arrastrando" style={style} aria-hidden="true">
            <Cara dragging />
          </div>,
          document.body,
        )}
    </>
  );
}
