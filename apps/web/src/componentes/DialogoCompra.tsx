import { AlertDialog } from '@base-ui/react/alert-dialog';
import type { RefObject } from 'react';
import type { TeamView } from '../contrato/tipos';
import { fichas, Precio } from './Ficha';
import { Galleta } from './Galleta';

interface Props {
  /** Equipo que paga. `null` con el diálogo cerrado. */
  buyer: TeamView | null;
  cost: number;
  /** Qué se lleva. El saldo que queda se añade detrás. */
  text: string;
  busy: boolean;
  /** Botón que lo abrió, para devolverle el foco. */
  opener: RefObject<HTMLButtonElement | null>;
  onBuy: (team: TeamView) => void;
  onClose: () => void;
}

/** Confirma quién paga y cuánto le queda antes de comprar. */
export function DialogoCompra({ buyer, cost, text, busy, opener, onBuy, onClose }: Props) {
  return (
    <AlertDialog.Root open={!!buyer} onOpenChange={(open) => !open && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="velo" />
        <AlertDialog.Popup
          className="dialogo dialogo-corto"
          // Tras comprar, el botón que abrió el diálogo ya no existe.
          finalFocus={() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('.titular'))}
        >
          {buyer && (
            <>
              <div className="dialogo-cabecera">
                <AlertDialog.Title>Comprar para {buyer.name}</AlertDialog.Title>
                <Galleta badge={buyer.badge} />
              </div>
              <AlertDialog.Description>
                {text} Después quedará{buyer.tokens - cost === 1 ? '' : 'n'} {fichas(buyer.tokens - cost)}.
              </AlertDialog.Description>
              <div className="dialogo-botones">
                <AlertDialog.Close className="boton">Cancelar</AlertDialog.Close>
                <button type="button" className="boton-principal" disabled={busy} onClick={() => onBuy(buyer)}>
                  Comprar <Precio n={cost} />
                </button>
              </div>
            </>
          )}
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
