import { useState, type CSSProperties } from 'react';
import type { TeamView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { Galleta } from './Galleta';
import { Rayos, Rotulo } from './Rotulo';
import { sinMovimiento } from './Vuelo';

/**
 * Cartel que cruza la pantalla al empezar un turno y dice de quién es. No tapa
 * los toques y se quita solo. Al recargar a mitad de turno no vuelve a salir.
 */
export function Telon({ roundId, team }: { roundId: string | null; team: TeamView }) {
  const [seen, setSeen] = useState(roundId);
  const [shown, setShown] = useState<string | null>(null);
  if (roundId !== seen) {
    setSeen(roundId);
    setShown(roundId && !sinMovimiento() ? roundId : null);
  }
  if (!shown) return null;
  return (
    <div
      key={shown}
      className="telon"
      aria-hidden="true"
      style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}
      onAnimationEnd={(event) => event.target === event.currentTarget && setShown(null)}
    >
      <Rayos />
      <span className="telon-escudo">
        <span className="estallido" />
        <Galleta badge={team.badge} />
      </span>
      <span className="telon-texto">
        <span className="cinta">Turno de</span>
        <Rotulo text={team.name} />
      </span>
    </div>
  );
}
