import { SignOutIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { GameView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { Cifra } from './Cifra';
import { Contador } from './Contador';
import { Fichas } from './Ficha';
import { Galleta } from './Galleta';
import { BotonMandos } from './Mandos';
import { BotonPantalla } from './PantallaCompleta';

/** Placa del equipo en juego, marcador de todos y salida. La partida queda guardada. */
export function Cabecera({ game, kicker, onExit }: { game: GameView; kicker: string; onExit: () => void }) {
  const active = game.teams.find((t) => t.id === game.activeTeamId)!;
  return (
    <header className="cabecera">
      <div className="placa" style={{ '--equipo': badgeColor(active.badge) } as CSSProperties}>
        <p key={active.id}>
          <span>{kicker}</span> <b>{active.name}</b>
        </p>
      </div>
      <Contador teams={game.teams} />
      <ul className="marcador" aria-label="Marcador" data-equipos={game.teams.length}>
        {game.teams.map((team) => (
          <li key={team.id} className={clsx(team.id === active.id && 'es-turno')} style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}>
            <Galleta badge={team.badge} />
            <span className="marcador-nombre">{team.name}</span>
            <span className="marcador-cartas">
              <b>
                <Cifra value={team.cards.length} />
              </b>
              <span aria-hidden="true">/{game.config.targetCards}</span>
              <span className="solo-lector"> de {game.config.targetCards} cartas, </span>
            </span>
            <Fichas n={team.tokens} />
          </li>
        ))}
      </ul>
      <BotonMandos teams={game.teams} className="boton-plano mandos-boton" />
      <BotonPantalla className="boton-plano cabecera-completa" />
      <button type="button" className="boton-plano salir" onClick={onExit}>
        <SignOutIcon aria-hidden /> Salir
      </button>
    </header>
  );
}
