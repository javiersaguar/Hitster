import { useContext, useEffect, type CSSProperties, type ReactNode } from 'react';
import { Cabecera } from '../componentes/Cabecera';
import { BordeUrgente } from '../componentes/Contador';
import { HostContext } from '../componentes/Mandos';
import { Telon } from '../componentes/Telon';
import { useClient } from '../componentes/Cliente';
import { usePaleta } from '../componentes/Paquetes';
import type { GameView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { useGame } from '../partida/usePartida';
import { Desafio } from './Desafio';
import { EntreTurnos } from './EntreTurnos';
import { Final } from './Final';
import { Resultado } from './Resultado';
import { Ronda } from './Ronda';

interface Props {
  gameId: string;
  tools?: ReactNode;
  onExit: () => void;
  onRematch: (game: GameView) => void;
}

/** Elige la pantalla según la fase. Toda la partida pasa por aquí. */
export function Partida({ gameId, onExit, onRematch }: Props) {
  const session = useGame(useClient(), gameId);
  const { game, missing, error, retry } = session;
  // El contador corre en la pantalla que tiene la partida, mientras se está viendo.
  const host = useContext(HostContext);
  useEffect(() => host?.clock.start(gameId), [host, gameId]);
  usePaleta(game ? (game.config.pack ?? null) : undefined);

  if (missing) {
    return (
      <main className="vacio">
        <h1>Esta partida ya no está</h1>
        <p>Puede que se haya cerrado al empezar otra.</p>
        <button type="button" className="boton-principal" onClick={onExit}>
          Volver al inicio
        </button>
      </main>
    );
  }
  if (!game) return <main className="vacio" aria-busy="true" />;
  if (game.phase === 'setup') {
    // Se cortó justo antes de repartir.
    return (
      <main className="vacio">
        <h1>Falta repartir las cartas</h1>
        {error && <p role="alert">{error.message}</p>}
        <button type="button" className="boton-principal" disabled={session.busy} onClick={() => void session.send({ type: 'StartGame' })}>
          Repartir
        </button>
        <button type="button" className="boton-plano" onClick={onExit}>
          Volver al inicio
        </button>
      </main>
    );
  }

  const { round, phase } = game;
  const result = round?.result ?? null;
  if (phase === 'finished' && !result) return <Final game={game} onRematch={() => onRematch(game)} onExit={onExit} />;

  const active = game.teams.find((t) => t.id === game.activeTeamId)!;
  return (
    <main className="mesa" data-fase={phase} data-solucion={!!result || undefined} style={{ '--equipo': badgeColor(active.badge) } as CSSProperties}>
      <BordeUrgente />
      <Telon roundId={phase === 'between_turns' ? null : (round?.id ?? null)} team={active} />
      <Cabecera game={game} kicker={phase === 'between_turns' ? 'Siguiente' : 'Turno de'} onExit={onExit} />
      {error && (
        <div className="aviso aviso-mesa" role="alert">
          <p>{error.message}</p>
          <button type="button" className="boton" onClick={retry ?? session.clearError}>
            {retry ? 'Reintentar' : 'Entendido'}
          </button>
        </div>
      )}
      {phase === 'between_turns' && <EntreTurnos game={game} session={session} />}
      {round && (phase === 'listening' || phase === 'placing') && <Ronda key={round.id} game={game} round={round} session={session} />}
      {round && phase === 'challenging' && <Desafio game={game} round={round} session={session} />}
      {round && result && (
        <Resultado game={game} round={round} result={result} session={session} last={phase === 'finished'} />
      )}
    </main>
  );
}
