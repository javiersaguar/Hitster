import clsx from 'clsx';
import { createPortal } from 'react-dom';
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

function Cara({ dragging }: { dragging?: boolean }) {
  return (
    <>
      <span className="carta-oculta-disco" aria-hidden="true" />
      <b>¿Qué año es?</b>
      <span>{dragging ? 'Soltadla entre dos cartas' : 'Arrastradla a la línea'}</span>
    </>
  );
}

/** Funda boca abajo: es la carta del turno, sin año ni título. */
export function CartaOculta({ disabled, dragging, style, ...pointer }: Props) {
  return (
    <>
      <button
        type="button"
        className={clsx('carta-oculta', dragging && 'es-origen')}
        disabled={disabled}
        aria-hidden={dragging || undefined}
        {...pointer}
      >
        <Cara />
      </button>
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
