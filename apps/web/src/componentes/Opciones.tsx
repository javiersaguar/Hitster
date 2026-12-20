import type { ReactElement, ReactNode } from 'react';
import { Dialogo } from './Dialogo';
import { PruebaSonido } from './PruebaSonido';
import { Volumen } from './Volumen';

export function Opciones({ trigger, tools, onExit }: { trigger: ReactElement; tools?: ReactNode; onExit: () => void }) {
  return (
    <Dialogo trigger={trigger} title="Opciones">
      <div className="opciones">
        <Volumen />
        <PruebaSonido />
        {tools}
        <button type="button" className="boton" onClick={onExit}>
          Salir al inicio
        </button>
        <p className="nota">La partida se guarda y podréis continuarla.</p>
      </div>
    </Dialogo>
  );
}
