import { ArrowRightIcon, CheckCircleIcon, CoinsIcon, HourglassLowIcon, HandPalmIcon, ProhibitIcon } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { useSolutionMusic } from '../audio/useMusica';
import { AvisoRespuesta } from '../componentes/AvisoRespuesta';
import { Confeti } from '../componentes/Confeti';
import { FichaIcono, Precio, fichas } from '../componentes/Ficha';
import { Funda } from '../componentes/Funda';
import { Linea } from '../componentes/Linea';
import { Odometro } from '../componentes/Odometro';
import { Focos, Rayos } from '../componentes/Rotulo';
import { Titular } from '../componentes/Titular';
import { Volumen } from '../componentes/Volumen';
import { anotarSalida } from '../componentes/Vuelo';
import { gapLabel, lowerFirst } from '../contrato/huecos';
import type { GameView, RoundResult, RoundView, TokenMovement } from '../contrato/tipos';
import type { GameSession } from '../partida/usePartida';

/** Lo que tarda en saberse el año. Va a la par de `--revela` en los estilos. */
const REVEAL_SECONDS = 1.85;

const reasons: Record<TokenMovement['reason'], string> = {
  answer: 'por acertar artista y título',
  challenge: 'por el HITSTER',
  hint: 'por la parte icónica',
  clue: 'por la pista del año',
  hint_refund: 'devuelta, la pista no cargó',
  purchase: 'por comprar una carta',
};

interface Props {
  game: GameView;
  round: RoundView;
  result: RoundResult;
  session: GameSession;
  /** Era la última carta: al seguir se ve el final. */
  last: boolean;
}

export function Resultado({ game, round, result, session, last }: Props) {
  const nameOf = (id: string) => game.teams.find((t) => t.id === id)!.name;
  const active = game.teams.find((t) => t.id === round.teamId)!;
  const before = active.cards.filter((c) => c.id !== result.card.id);
  const { card, answer } = result;
  const winner = result.awardedTo && nameOf(result.awardedTo);
  const late = result.challenges.filter((c) => c.correct && !c.won && !result.placementCorrect);
  const purchased = !!result.purchased;
  const tone = result.placementCorrect || purchased ? 'acierto' : winner ? 'desafio' : 'descarte';
  const timedOut = !!result.timedOut;
  useSolutionMusic(game.id, card.id, REVEAL_SECONDS);
  const Icon = timedOut ? HourglassLowIcon : purchased ? CoinsIcon : result.placementCorrect ? CheckCircleIcon : winner ? HandPalmIcon : ProhibitIcon;
  const [awardError, setAwardError] = useState<string | null>(null);
  const canAward = !purchased && !timedOut && !answer.tokenAwarded && !answer.atTokenCap;

  const award = async () => {
    setAwardError(null);
    const ok = await session.send({ type: 'AwardSpokenAnswer' });
    if (!ok) setAwardError('No se ha podido sumar la ficha.');
  };

  const sleeve = useRef<HTMLDivElement>(null);
  const next = async () => {
    if (result.awardedTo) anotarSalida({ card, from: sleeve.current!.getBoundingClientRect() });
    if (!(await session.send({ type: 'Continue' }))) anotarSalida(null);
  };

  return (
    <>
      <div className="cartel cartel-solucion" data-tono={tone}>
        <Rayos />
        <Focos />
        {/* La carta llega boca abajo, tiembla y se da la vuelta. */}
        <div className="resultado-escena">
          <div ref={sleeve} className="resultado-giro">
            <div className="resultado-funda">
              <Funda card={card} className="resultado-caratula" />
              <b>
                <Odometro value={card.year} />
              </b>
              <strong>{card.title}</strong>
              <span>{card.artist}</span>
            </div>
            <span className="resultado-dorso" aria-hidden="true">?</span>
          </div>
        </div>
        <div className="resultado-texto">
          <p className="resultado-marca">
            <Icon weight="fill" aria-hidden />
            {timedOut ? 'Se acabó el tiempo' : purchased ? 'Carta comprada' : result.placementCorrect ? 'Acierto' : winner ? 'Gana el HITSTER' : 'Carta descartada'}
          </p>
          <Titular>{winner ? `Carta para ${winner}` : 'Nadie se lleva la carta'}</Titular>
          <p className="entradilla">
            {round.placement
              ? `Es de ${card.year} y estaba puesta ${lowerFirst(gapLabel(before, round.placement.gap))}. ${result.placementCorrect ? 'Encaja.' : 'No encaja.'}`
              : timedOut
                ? `Es de ${card.year}. El tiempo se acabó antes de poner la carta.`
                : `Es de ${card.year} y llega ya colocada en la línea.`}
            {late.map((c) => ` El hueco de ${nameOf(c.teamId)} también valía, pero se confirmó después.`)}
          </p>
          {canAward && (
            <button type="button" className="boton boton-ficha" disabled={session.busy} onClick={() => void award()}>
              Sumar 1 ficha <Precio n={1} />
            </button>
          )}
          {answer.tokenAwarded && (
            <p className="nota" role="status">
              Ficha sumada: artista y título acertados.
            </p>
          )}
          {answer.atTokenCap && (
            <p className="nota">
              Artista y título correctos, pero {active.name} ya está en el máximo de {fichas(game.config.maxTokens)}
            </p>
          )}
          {awardError && (
            <p className="campo-error" role="alert">
              {awardError}
            </p>
          )}
          {(result.movements.length > 0 || answer.atTokenCap) && (
            <ul className="resultado-fichas" aria-label="Fichas de este turno">
              {result.movements.map((m, i) => (
                <li key={i}>
                  <FichaIcono />
                  <b>
                    {m.amount > 0 ? '+' : '-'}
                    {fichas(Math.abs(m.amount))}
                  </b>{' '}
                  {nameOf(m.teamId)}, {reasons[m.reason]}
                </li>
              ))}
            </ul>
          )}
          {!purchased && <AvisoRespuesta gameId={game.id} roundId={round.id} />}
        </div>
        {winner && <Confeti shots={[REVEAL_SECONDS]} amount={tone === 'acierto' ? 80 : 45} />}
      </div>

      <Linea team={active} teams={game.teams} round={round} note={result.awardedTo && !result.placementCorrect && !purchased ? `La carta pasa a la línea de ${winner}` : undefined} />

      <footer className="accion">
        <p>{last ? `${winner}: ${game.config.targetCards} de ${game.config.targetCards} cartas.` : winner ? `Al aceptar, la carta pasa a la línea de ${winner}.` : ''}</p>
        <Volumen />
        {last ? (
          <button type="button" className="boton-principal" disabled={session.busy} onClick={() => void session.send({ type: 'Continue' })}>
            Ver el final
          </button>
        ) : (
          <button type="button" className="boton-principal" disabled={session.busy} onClick={() => void next()}>
            Aceptar <ArrowRightIcon weight="bold" aria-hidden />
          </button>
        )}
      </footer>
    </>
  );
}
