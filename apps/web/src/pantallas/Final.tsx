import { ArrowsClockwiseIcon, CrownSimpleIcon } from '@phosphor-icons/react';
import type { CSSProperties } from 'react';
import { Carta } from '../componentes/Carta';
import { Confeti } from '../componentes/Confeti';
import { FuegosArtificiales } from '../componentes/FuegosArtificiales';
import { Galleta } from '../componentes/Galleta';
import { Rayos, Rotulo } from '../componentes/Rotulo';
import { Titular } from '../componentes/Titular';
import { sinMovimiento } from '../componentes/Vuelo';
import type { GameView } from '../contrato/tipos';
import { badgeColor } from '../marca';

const how = {
  placement: 'La carta que faltaba llegó colocándola en su sitio.',
  challenge: 'La carta que faltaba llegó ganando un HITSTER.',
  purchase: 'La carta que faltaba llegó comprándola.',
};

export function Final({ game, onRematch, onExit }: { game: GameView; onRematch: () => void; onExit: () => void }) {
  const { outcome } = game;
  const winner = outcome?.kind === 'winner' ? game.teams.find((t) => t.id === outcome.teamId)! : null;
  const others = game.teams.filter((t) => t !== winner).sort((a, b) => b.cards.length - a.cards.length);

  return (
    <main className="final" style={{ '--equipo': winner ? badgeColor(winner.badge) : undefined } as CSSProperties} data-ganador={!!winner}>
      <FuegosArtificiales still={sinMovimiento()} paused={false} seconds={winner ? 40 : 0} />
      <header className="final-placa">
        {winner && (
          <span className="final-escudo" aria-hidden="true">
            <Rayos />
            <Galleta badge={winner.badge} />
            <CrownSimpleIcon weight="fill" className="final-corona" />
          </span>
        )}
        <div className="final-titulo">
          <Titular>
            {winner ? (
              <>
                <span className="solo-lector">{`Victoria de ${winner.name}`}</span>
                <span className="cinta" aria-hidden="true">
                  Victoria de
                </span>
                <Rotulo text={winner.name} />
              </>
            ) : (
              'Se acabaron las canciones'
            )}
          </Titular>
          <p>
            {outcome?.kind === 'winner' ? how[outcome.via] : `Nadie ha llegado a ${game.config.targetCards} cartas, así que la partida termina sin ganador.`}
          </p>
        </div>
      </header>

      {winner && (
        <ol className="final-cartas" aria-label={`Línea de ${winner.name}`}>
          {winner.cards.map((card, i) => (
            <li key={card.id} style={{ '--i': i } as CSSProperties}>
              <Carta card={card} />
            </li>
          ))}
        </ol>
      )}

      <ul className="entre-lineas final-resto" aria-label={winner ? 'Los demás equipos' : 'Líneas finales'}>
        {others.map((team) => (
          <li key={team.id} style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}>
            <div className="entre-equipo">
              <Galleta badge={team.badge} />
              <b>{team.name}</b>
              <span>
                {team.cards.length} de {game.config.targetCards}
              </span>
            </div>
            <ol className="entre-anios" aria-label={`Cartas de ${team.name}`}>
              {team.cards.map((card) => (
                <li key={card.id}>{card.year}</li>
              ))}
            </ol>
          </li>
        ))}
      </ul>

      <footer className="accion">
        <button type="button" className="boton" onClick={onExit}>
          Salir al inicio
        </button>
        <button type="button" className="boton-principal" onClick={onRematch}>
          <ArrowsClockwiseIcon weight="bold" aria-hidden /> Revancha
        </button>
      </footer>
      {winner && <Confeti shots={[0.5, 1.7, 3.2]} />}
    </main>
  );
}
