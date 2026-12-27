import { LightningIcon } from '@phosphor-icons/react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { CartaOculta, CartaPuesta } from '../componentes/CartaOculta';
import { useClient } from '../componentes/Cliente';
import { Precio } from '../componentes/Ficha';
import { Galleta } from '../componentes/Galleta';
import { Linea } from '../componentes/Linea';
import { useDecides } from '../componentes/Mandos';
import { Focos, Rayos, Rotulo } from '../componentes/Rotulo';
import { Titular } from '../componentes/Titular';
import { useArrastre } from '../componentes/useArrastre';
import { gapLabel, lowerFirst } from '../contrato/huecos';
import type { GameView, RoundView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { nextRival } from '../partida/reloj';
import { useColocacion } from '../partida/useColocacion';
import type { GameSession } from '../partida/usePartida';

/** Tras colocar, cada rival decide si hace HITSTER con la línea delante. */
export function Desafio({ game, round, session }: { game: GameView; round: RoundView; session: GameSession }) {
  const active = game.teams.find((t) => t.id === round.teamId)!;
  const pending = round.pendingRivals;
  const rival = nextRival(game);
  const cost = game.config.costs.challenge;
  const revealing = useRef(false);
  const place = useColocacion(useClient(), round.id, rival?.id ?? null);
  const { gap } = place;
  // Aceptar ya ha costado la ficha: desde ahí solo queda elegir hueco.
  const accepted = !!rival && round.accepted === rival.id;
  // En los móviles de los demás equipos se ve lo que decide el rival, sin tocarlo.
  const decides = useDecides(rival);

  useEffect(() => {
    if (pending.length || session.busy || revealing.current) return;
    revealing.current = true;
    void session.send({ type: 'Reveal' }).finally(() => {
      revealing.current = false;
    });
  }, [pending.length, session]);

  const confirm = async () => {
    if (rival && gap) await session.send({ type: 'Challenge', teamId: rival.id, gap });
  };
  const accept = async () => {
    if (rival) await session.send({ type: 'AcceptChallenge', teamId: rival.id });
  };
  const pass = async () => {
    if (rival) await session.send({ type: 'PassChallenge', teamId: rival.id });
  };
  const drag = useArrastre({
    enabled: accepted && decides && !session.busy,
    onHover: place.hover,
    onDrop: place.choose,
  });

  if (!rival) {
    return (
      <div className="cartel cartel-revela" role="status">
        <Focos />
        <Titular>Se revela la canción</Titular>
        <p className="entradilla">Todos los rivales han decidido.</p>
      </div>
    );
  }

  const color = { '--equipo': badgeColor(rival.badge) } as CSSProperties;

  if (!accepted) {
    return (
      <div className="fase">
        <div className="cartel cartel-hitster" style={color}>
          <Rayos />
          {/* La clave hace que el cartel vuelva a entrar con cada rival. */}
          <span key={`escudo-${rival.id}`} className="cartel-escudo" aria-hidden="true">
            <span className="estallido" />
            <Galleta badge={rival.badge} />
          </span>
          <p key={rival.id} className="cartel-kicker cinta">
            <Galleta badge={rival.badge} />
            {rival.name}
          </p>
          <Titular>
            <span className="solo-lector">¿HITSTER?</span>
            <Rotulo key={rival.id} text="¿HITSTER?" />
          </Titular>
          {decides ? (
            <div className="cartel-botones">
              <button type="button" className="boton-principal boton-coral" disabled={session.busy || rival.tokens < cost} onClick={() => void accept()}>
                <LightningIcon weight="fill" aria-hidden /> Sí, HITSTER <Precio n={cost} desafio />
              </button>
              <button type="button" className="boton" disabled={session.busy} onClick={() => void pass()}>
                No
              </button>
            </div>
          ) : (
            <p className="nota">Lo decide {rival.name}.</p>
          )}
          {decides && (
            <p className="nota">
              {rival.tokens < cost ? 'No os quedan fichas para el HITSTER.' : 'Si decís que sí, gastáis la ficha y no se puede cancelar.'}
            </p>
          )}
        </div>

        <Linea team={active} teams={game.teams} round={round} note={`Puesta ${lowerFirst(gapLabel(active.cards, round.placement!.gap))}`} />
      </div>
    );
  }

  return (
    <div className="fase">
      <div className="desafio" style={color}>
        <Rayos />
        <span className="cartel-escudo" aria-hidden="true">
          <span className="estallido" />
          <Galleta badge={rival.badge} />
        </span>
        <Titular>HITSTER de {rival.name}</Titular>
        <p className="entradilla">{decides ? 'Arrastrad la carta entre dos de la línea, o elegid el sitio.' : `${rival.name} elige otro sitio para la carta.`}</p>
        {!gap && decides && <CartaOculta returned={place.returned} disabled={session.busy} dragging={drag.dragging} style={drag.ghostStyle} {...drag.bind} />}
      </div>

      <Linea
        team={active}
        teams={game.teams}
        round={round}
        choice={decides ? { value: gap, onChange: place.choose, legend: `Hueco que elige ${rival.name}`, tone: 'desafiar' } : null}
        openGap={place.over}
        placed={
          gap &&
          (decides ? (
            <CartaOculta placed disabled={session.busy} dragging={drag.dragging} away={drag.away} style={drag.ghostStyle} {...drag.bind} />
          ) : (
            <CartaPuesta team={rival} />
          ))
        }
        placedAt={gap}
        remote={place.remote}
        held={place.held}
        note={decides ? 'Elegid uno de los huecos libres' : undefined}
      />

      <footer className="accion">
        <p role="status">
          {gap ? (
            <>
              {rival.name}: <b>{lowerFirst(gapLabel(active.cards, gap))}</b>.
            </>
          ) : decides ? (
            `Elegid el sitio de ${rival.name} entre las cartas.`
          ) : (
            `${rival.name} está pensando dónde va.`
          )}
        </p>
        {decides && (
          <button type="button" className="boton-principal boton-coral" disabled={!gap || place.held || session.busy} onClick={() => void confirm()}>
            Confirmar HITSTER
          </button>
        )}
      </footer>
    </div>
  );
}
