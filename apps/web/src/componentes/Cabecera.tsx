import { BookOpenIcon, GearSixIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import type { CSSProperties, ReactNode } from 'react';
import type { GameView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { Fichas } from './Ficha';
import { Galleta } from './Galleta';
import { Opciones } from './Opciones';
import { Reglas } from './Reglas';

/** Placa del equipo en juego, marcador de todos y accesos fijos. */
export function Cabecera({ game, kicker, tools, onExit }: { game: GameView; kicker: string; tools?: ReactNode; onExit: () => void }) {
  const active = game.teams.find((t) => t.id === game.activeTeamId)!;
  return (
    <header className="cabecera">
      <div className="placa" style={{ '--equipo': badgeColor(active.badge) } as CSSProperties}>
        <Galleta badge={active.badge} />
        <p>
          <span>{kicker}</span> <b>{active.name}</b>
        </p>
      </div>
      <ul className="marcador" aria-label="Marcador" data-equipos={game.teams.length}>
        {game.teams.map((team) => (
          <li key={team.id} className={clsx(team.id === active.id && 'es-turno')}>
            <Galleta badge={team.badge} />
            <span className="marcador-nombre">{team.name}</span>
            <span className="marcador-cartas">
              <b>{team.cards.length}</b>
              <span aria-hidden="true">/{game.config.targetCards}</span>
              <span className="solo-lector"> de {game.config.targetCards} cartas, </span>
            </span>
            <Fichas n={team.tokens} />
          </li>
        ))}
      </ul>
      <nav className="accesos" aria-label="Ayuda y ajustes">
        <Reglas
          trigger={
            <button type="button" className="boton-plano">
              <BookOpenIcon aria-hidden /> <span>Reglas</span>
            </button>
          }
        />
        <Opciones
          tools={tools}
          onExit={onExit}
          trigger={
            <button type="button" className="boton-plano">
              <GearSixIcon aria-hidden /> <span>Opciones</span>
            </button>
          }
        />
      </nav>
    </header>
  );
}
