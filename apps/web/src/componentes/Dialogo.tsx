import { Dialog } from '@base-ui/react/dialog';
import { XIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import type { ReactElement, ReactNode } from 'react';

interface Props {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  /** Para lo que necesita dos columnas. */
  wide?: boolean;
  children: ReactNode;
}

export function Dialogo({ trigger, open, onOpenChange, title, wide = false, children }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger render={trigger} />}
      <Dialog.Portal>
        <Dialog.Backdrop className="velo" />
        <Dialog.Popup className={clsx('dialogo', wide && 'dialogo-ancho')}>
          <div className="dialogo-cabecera">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="boton-plano" aria-label="Cerrar">
              <XIcon aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const CerrarDialogo = Dialog.Close;
