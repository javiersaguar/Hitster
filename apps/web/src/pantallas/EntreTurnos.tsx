import { AlertDialog } from '@base-ui/react/alert-dialog';
import clsx from 'clsx';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { coverUrl } from '../caratulas';
import { fichas, Fichas, Precio } from '../componentes/Ficha';
import { Galleta } from '../componentes/Galleta';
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
  const anyoneCanBuy = game.teams.some((team) => !whyNot(team));

  return (
    <>
      <div className="entre">
        <Titular>{anyoneCanBuy ? '¿Alguien compra una carta?' : `Siguiente turno: ${next.name}`}</Titular>
        <p className="entradilla" role="status">
          {bought && boughtBy
            ? `Carta para ${boughtBy.name}: «${bought.card.title}», de ${bought.card.year}.`
            : anyoneCanBuy
              ? `Cuesta ${fichas(cost)} y llega ya colocada en la línea. Solo antes de empezar el turno.`
              : 'Ningún equipo puede comprar ahora.'}
        </p>
        <ul ref={list} className="entre-lineas">
          {game.teams.map((team) => {
            const reason = whyNot(team);
            return (
              <li
                key={team.id}
                className={clsx(team.id === next.id && 'es-turno')}
                style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}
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
                      {coverUrl(card) && <img src={coverUrl(card)!} alt="" />}
                      {card.year}
                      <span className="solo-lector">
                        , {card.title}, {card.artist}
                      </span>
                    </li>
                  ))}
                </ol>
                {reason ? (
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
          {game.deckRemaining === 1 ? 'Queda 1 canción' : `Quedan ${game.deckRemaining} canciones`} en el mazo.
        </p>
        <button type="button" className="boton-principal" disabled={session.busy} onClick={() => void session.send({ type: 'StartTurn' })}>
          Empezar turno
        </button>
      </footer>

      <AlertDialog.Root open={!!buyer} onOpenChange={(open) => !open && setBuyer(null)}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="velo" />
          <AlertDialog.Popup
            className="dialogo dialogo-corto"
            // Tras comprar, el botón que abrió el diálogo ya no existe.
            finalFocus={() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('.titular'))}
          >
            {buyer && (
              <>
                <div className="dialogo-cabecera">
                  <AlertDialog.Title>Comprar para {buyer.name}</AlertDialog.Title>
                  <Galleta badge={buyer.badge} />
                </div>
                <AlertDialog.Description>
                  Una carta del mazo, visible y ya colocada en su línea. Después quedará{buyer.tokens - cost === 1 ? '' : 'n'}{' '}
                  {fichas(buyer.tokens - cost)}.
                </AlertDialog.Description>
                <div className="dialogo-botones">
                  <AlertDialog.Close className="boton">Cancelar</AlertDialog.Close>
                  <button
                    type="button"
                    className="boton-principal"
                    disabled={session.busy}
                    onClick={() => void session.send({ type: 'BuyCard', teamId: buyer.id }).then(() => setBuyer(null))}
                  >
                    Comprar <Precio n={cost} />
                  </button>
                </div>
              </>
            )}
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
