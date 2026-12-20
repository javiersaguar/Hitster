import { Reglas } from '../componentes/Reglas';
import type { GameView } from '../contrato/tipos';
import { BRAND } from '../marca';

const listed = new Intl.ListFormat('es', { type: 'conjunction' });

export function Inicio({ saved, onCreate, onResume }: { saved: GameView | null; onCreate: () => void; onResume: () => void }) {
  return (
    <main className="inicio">
      <div className="inicio-texto">
        <h1>{BRAND}</h1>
        <p>Escuchad diez segundos de una canción y colocadla en su año.</p>
        <div className="inicio-botones">
          {saved && (
            <button type="button" className="boton-principal" onClick={onResume}>
              Continuar partida
            </button>
          )}
          <button type="button" className={saved ? 'boton' : 'boton-principal'} onClick={onCreate}>
            Crear partida
          </button>
          <Reglas
            trigger={
              <button type="button" className="boton">
                Ver las reglas
              </button>
            }
          />
        </div>
        {saved && <p className="nota">Guardada: {listed.format(saved.teams.map((t) => `${t.name} (${t.cards.length})`))}.</p>}
      </div>
      <div className="inicio-plato" aria-hidden="true">
        <span className="inicio-vinilo" />
        <span className="inicio-brazo" />
      </div>
    </main>
  );
}
