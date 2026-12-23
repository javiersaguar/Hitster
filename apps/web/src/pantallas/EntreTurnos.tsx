import { VinylRecordIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Funda } from '../componentes/Funda';
import { DialogoCompra } from '../componentes/DialogoCompra';
import { fichas, Fichas, Precio } from '../componentes/Ficha';
import { Galleta } from '../componentes/Galleta';
import { SelloPaquete } from '../componentes/Paquetes';
import { Titular } from '../componentes/Titular';
import { anotarSalida, salidaPendiente, sinMovimiento, Vuelo, type Viaje } from '../componentes/Vuelo';
import type { GameView, TeamView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import type { GameSession } from '../partida/usePartida';

/** Todas las líneas a la vez: es el momento de comparar y de comprar. */
export function EntreTurnos({ game, session }: { game: GameView; session: GameSession }) {
  const [buyer, setBuyer] = useState<TeamView | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const next = game.teams.find((t) => t.id === game.activeTeamId)!;
  const cost = game.config.costs.purchase;
  const bought = game.lastPurchase;
  const boughtBy = bought && game.teams.find((t) => t.id === bought.teamId);

  const [flight, setFlight] = useState<Viaje | null>(salidaPendiente);
  const list = useRef<HTMLUListElement>(null);
  const seen = useRef(bought?.card.id);
  useEffect(() => anotarSalida(null), []);
  useLayoutEffect(() => {
    if (!bought || seen.current === bought.card.id) return;
    seen.current = bought.card.id;
    if (!sinMovimiento()) setFlight({ card: bought.card, from: null });
  }, [bought]);

  const whyNot = (team: TeamView) => {
    if (game.purchasedThisWindow.includes(team.id)) return 'Compra hecha';
    if (!game.deckRemaining) return 'No quedan cartas';
    if (team.tokens < cost) return `Falta${cost - team.tokens === 1 ? '' : 'n'} ${fichas(cost - team.tokens)}`;
    return null;
  };
  // Si se compra la canción que suena, aquí solo se comparan las líneas.
  const buysHere = game.config.purchaseTiming === 'between_turns';
  const anyoneCanBuy = buysHere && game.teams.some((team) => !whyNot(team));

  return (
    <>
      <div className="entre">
        <Titular>{anyoneCanBuy ? '¿Alguien compra una carta?' : `Siguiente turno: ${next.name}`}</Titular>
        <p className="entradilla" role="status">
          {bought && boughtBy
            ? `Carta para ${boughtBy.name}: «${bought.card.title}», de ${bought.card.year}.`
            : anyoneCanBuy
              ? `Cuesta ${fichas(cost)} y llega ya colocada en la línea. Solo antes de empezar el turno.`
              : buysHere
                ? 'Ningún equipo puede comprar ahora.'
                : `Si no os sabéis la canción, podréis comprarla mientras suena por ${fichas(cost)}.`}
        </p>
        <ul ref={list} className="entre-lineas">
          {game.teams.map((team, i) => {
            const reason = whyNot(team);
            return (
              <li
                key={team.id}
                className={clsx(team.id === next.id && 'es-turno')}
                style={{ '--equipo': badgeColor(team.badge), '--i': i } as CSSProperties}
              >
                <div className="entre-equipo">
                  <Galleta badge={team.badge} />
                  <b>{team.name}</b>
                  <span>
                    {team.cards.length} de {game.config.targetCards}
                  </span>
                  <Fichas n={team.tokens} />
                </div>
                <ol className="entre-anios" aria-label={`Cartas de ${team.name}`}>
                  {team.cards.map((card) => (
                    <li
                      key={card.id}
                      data-carta={card.id}
                      className={clsx(card.id === bought?.card.id && 'es-nueva', card.id === flight?.card.id && 'es-llegando')}
                      title={`${card.title}, ${card.artist}`}>
                      <Funda card={card} />
                      {card.year}
                      <span className="solo-lector">
                        , {card.title}, {card.artist}
                      </span>
                    </li>
                  ))}
                </ol>
                {!buysHere ? null : reason ? (
                  <span className="entre-motivo">{reason}</span>
                ) : (
                  <button
                    type="button"
                    className="boton boton-ficha"
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setBuyer(team);
                    }}
                  >
                    Comprar carta <Precio n={cost} /> <span className="solo-lector">para {team.name}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {flight && (
        <Vuelo
          key={flight.card.id}
          viaje={flight}
          target={() => list.current?.querySelector<HTMLElement>(`[data-carta="${CSS.escape(flight.card.id)}"]`) ?? null}
          onDone={() => setFlight(null)}
        />
      )}

      <footer className="accion">
        <p>
          <SelloPaquete pack={game.config.pack} />
          {game.deckRemaining === 1 ? 'Queda 1 canción' : `Quedan ${game.deckRemaining} canciones`} en el mazo.
        </p>
        <button type="button" className="boton-principal" disabled={session.busy} onClick={() => void session.send({ type: 'StartTurn' })}>
          <VinylRecordIcon weight="fill" aria-hidden /> Empezar turno
        </button>
      </footer>

      <DialogoCompra
        buyer={buyer}
        cost={cost}
        text="Una carta del mazo, visible y ya colocada en su línea."
        busy={session.busy}
        opener={opener}
        onBuy={(team) => void session.send({ type: 'BuyCard', teamId: team.id }).then(() => setBuyer(null))}
        onClose={() => setBuyer(null)}
      />
    </>
  );
}
