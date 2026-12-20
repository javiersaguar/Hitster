import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CartaOculta } from '../componentes/CartaOculta';
import { Precio } from '../componentes/Ficha';
import { Galleta } from '../componentes/Galleta';
import { Linea } from '../componentes/Linea';
import { Titular } from '../componentes/Titular';
import { useArrastre } from '../componentes/useArrastre';
import { gapLabel, lowerFirst } from '../contrato/huecos';
import type { GameView, GapRef, RoundView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import type { GameSession } from '../partida/usePartida';

/** Tras colocar, cada rival decide en un cartel si hace HITSTER. */
export function Desafio({ game, round, session }: { game: GameView; round: RoundView; session: GameSession }) {
  const [gap, setGap] = useState<GapRef | null>(null);
  const [openGap, setOpenGap] = useState<GapRef | null>(null);
  const [placing, setPlacing] = useState(false);

  const active = game.teams.find((t) => t.id === round.teamId)!;
  const at = game.teams.indexOf(active);
  const rivals = [...game.teams.slice(at + 1), ...game.teams.slice(0, at)];
  const pending = round.pendingRivals;
  const rival = rivals.find((t) => pending.includes(t.id)) ?? null;
  const cost = game.config.costs.challenge;
  const placed = round.placement!.gap;
  const revealing = useRef(false);

  useEffect(() => {
    setGap(null);
    setPlacing(false);
    setOpenGap(null);
  }, [rival?.id]);

  useEffect(() => {
    if (pending.length || session.busy || revealing.current) return;
    revealing.current = true;
    void session.send({ type: 'Reveal' }).finally(() => {
      revealing.current = false;
    });
  }, [pending.length, session]);

  const confirm = async (chosen = gap) => {
    if (!rival || !chosen) return;
    if (await session.send({ type: 'Challenge', teamId: rival.id, gap: chosen })) {
      setPlacing(false);
      setGap(null);
    }
  };
  const pass = async () => {
    if (!rival) return;
    await session.send({ type: 'PassChallenge', teamId: rival.id });
  };
  const drop = (next: GapRef) => {
    setGap(next);
    if (!session.busy) void confirm(next);
  };
  const drag = useArrastre({
    enabled: placing && !session.busy,
    onHover: setOpenGap,
    onDrop: drop,
  });

  if (!rival) {
    return (
      <div className="cartel" role="status">
        <Titular>Se revela la canción</Titular>
        <p className="entradilla">Todos los rivales han decidido.</p>
      </div>
    );
  }

  if (!placing) {
    return (
      <div className="cartel cartel-hitster" style={{ '--equipo': badgeColor(rival.badge) } as CSSProperties}>
        <p className="cartel-kicker">
          <Galleta badge={rival.badge} />
          {rival.name}
        </p>
        <Titular>¿HITSTER?</Titular>
        <p className="entradilla">
          La carta está puesta <b>{lowerFirst(gapLabel(active.cards, placed))}</b>. Si creéis que va en otro sitio, cambiadla a cambio de una
          ficha.
        </p>
        <div className="cartel-botones">
          <button type="button" className="boton-principal boton-coral" disabled={session.busy || rival.tokens < cost} onClick={() => setPlacing(true)}>
            Sí, HITSTER <Precio n={cost} />
          </button>
          <button type="button" className="boton" disabled={session.busy} onClick={() => void pass()}>
            No
          </button>
        </div>
        {rival.tokens < cost && <p className="nota">No os quedan fichas para el HITSTER.</p>}
      </div>
    );
  }

  return (
    <div className="fase">
      <div className="desafio">
        <Titular>HITSTER de {rival.name}</Titular>
        <p className="entradilla">Arrastrad la carta al hueco que elijáis, o marcadlo en la línea.</p>
        <CartaOculta disabled={session.busy} dragging={drag.dragging} style={drag.ghostStyle} {...drag.bind} />
      </div>

      <Linea
        team={active}
        teams={game.teams}
        round={round}
        choice={{ value: gap, onChange: setGap, legend: `Hueco que elige ${rival.name}`, tone: 'desafiar' }}
        openGap={openGap}
        note="Elegid uno de los huecos libres"
      />

      <footer className="accion">
        <p role="status">
          {gap ? (
            <>
              {rival.name}: <b>{lowerFirst(gapLabel(active.cards, gap))}</b>.
            </>
          ) : (
            `Elegid un hueco para ${rival.name}.`
          )}
        </p>
        <button type="button" className="boton" onClick={() => setPlacing(false)}>
          Cancelar
        </button>
        <button type="button" className="boton-principal boton-coral" disabled={!gap || session.busy} onClick={() => void confirm()}>
          Confirmar HITSTER <Precio n={cost} />
        </button>
      </footer>
    </div>
  );
}
