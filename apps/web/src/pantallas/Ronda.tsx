import { CheckIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useRef, useState } from 'react';
import { DEFINITIVE_FAILURES, usePlayer, useRoundAudio, type ClipName } from '../audio/useReproductor';
import { CartaOculta, CartaPuesta } from '../componentes/CartaOculta';
import { useClient } from '../componentes/Cliente';
import { DialogoCompra } from '../componentes/DialogoCompra';
import { Disco } from '../componentes/Disco';
import { Ecualizador } from '../componentes/Ecualizador';
import { fichas, Precio } from '../componentes/Ficha';
import { Linea } from '../componentes/Linea';
import { useDecides } from '../componentes/Mandos';
import { Focos } from '../componentes/Rotulo';
import { Titular } from '../componentes/Titular';
import { useArrastre } from '../componentes/useArrastre';
import { Volumen } from '../componentes/Volumen';
import { gapLabel, lowerFirst } from '../contrato/huecos';
import type { ClipView, GameView, RoundView } from '../contrato/tipos';
import { useColocacion } from '../partida/useColocacion';
import type { GameSession } from '../partida/usePartida';

const clipTitle = (clip: ClipView) => (clip.kind === 'intro' ? 'el principio de la canción' : 'la parte icónica');
const blank = { artist: '', title: '' };

/** Escucha y colocación. Comparten pantalla para poder decidir mientras suena. */
export function Ronda({ game, round, session }: { game: GameView; round: RoundView; session: GameSession }) {
  const client = useClient();
  const { clip, clipName, selectClip } = useRoundAudio(client, game, session.send);
  const { state: audio } = usePlayer();
  const place = useColocacion(client, round.id, round.teamId);
  const { gap } = place;

  const team = game.teams.find((t) => t.id === round.teamId)!;
  // En el móvil de otro equipo se ve cómo colocan la carta, sin tocarla.
  const decides = useDecides(team);
  const heard = game.phase === 'placing';
  // Se puede confirmar en cuanto la canción ha empezado a sonar, sin esperar al final.
  const started = heard || round.main.status === 'in_progress' || round.main.status === 'heard';
  const hint = round.hint;
  const cost = game.config.costs.hint;
  const buys = game.config.purchaseTiming === 'during_song';
  const price = game.config.costs.purchase;
  const clueCost = game.config.costs.clue;
  const [buying, setBuying] = useState(false);
  const buyButton = useRef<HTMLButtonElement>(null);

  const submit = (chosen = gap) => {
    if (!chosen) return;
    void session.send({ type: 'SubmitPlacement', gap: chosen, answer: blank });
  };
  const unlock = async () => {
    if (await session.send({ type: 'UnlockHint' })) selectClip('hint', true);
  };
  const drag = useArrastre({
    enabled: !session.busy && decides,
    onHover: place.hover,
    onDrop: place.choose,
  });

  const title = heard ? '¿Dónde va esta canción?' : audio.status === 'error' ? 'No se oye nada' : audio.status === 'playing' ? 'Escuchad bien' : 'Pulsad el disco';

  return (
    <>
      <div className={clsx('escenario', (buys || game.config.clues) && 'con-compra')}>
        <div className="plato">
          <Focos />
          <Ecualizador />
          <div className="plato-disco">
            {clip && <Disco clip={clip} name={clipTitle(clip)} />}
          </div>
          <div className="plato-texto">
            <Titular>
              <span key={title} className="titular-cambio">
                {title}
              </span>
            </Titular>
            <EstadoAudio game={game} round={round} clip={clip} clipName={clipName} session={session} />
          {hint?.ref && (
            <fieldset className="cortes">
              <legend className="solo-lector">Qué suena en el disco</legend>
              {(['main', 'hint'] as ClipName[]).map((name) => (
                <label key={name}>
                  <input type="radio" name="corte" checked={clipName === name} onChange={() => selectClip(name)} />
                  <span>{name === 'main' ? 'Principio' : 'Parte icónica'}</span>
                </label>
              ))}
            </fieldset>
          )}
          </div>
        </div>

        <div className="guia">
          {!gap && decides && <CartaOculta returned={place.returned} disabled={session.busy} dragging={drag.dragging} style={drag.ghostStyle} {...drag.bind} />}
          {round.clue && (
            <p className="pista-anio" role="status">
              <b>Ese mismo año…</b> {round.clue}
            </p>
          )}
          {!round.clue && <p className="nota">
            {decides
              ? 'El artista y el título se dicen en voz alta. Si acertáis los dos, sumáis la ficha al ver la solución.'
              : `Es el turno de ${team.name}. Cuando pongan la carta podréis hacer HITSTER.`}
          </p>}
          <div className="guia-pie">
            {decides && hint && hint.status === 'locked' && (
              <div className="pista-extra">
                <button type="button" className="boton boton-ficha" disabled={!heard || team.tokens < cost || session.busy} onClick={() => void unlock()}>
                  Escuchar parte icónica <Precio n={cost} />
                </button>
                {!heard && <p className="nota">Disponible cuando termine el principio.</p>}
                {heard && team.tokens < cost && <p className="nota">No os quedan fichas.</p>}
              </div>
            )}
            {decides && game.config.clues && !round.clue && (
              <div className="pista-extra">
                <button type="button" className="boton boton-ficha" disabled={!heard || team.tokens < clueCost || session.busy} onClick={() => void session.send({ type: 'UnlockClue' })}>
                  Pista del año <Precio n={clueCost} />
                </button>
                {hint?.status !== 'locked' && !heard && <p className="nota">Disponible cuando termine la canción.</p>}
                {hint?.status !== 'locked' && heard && team.tokens < clueCost && <p className="nota">No os quedan fichas.</p>}
              </div>
            )}
            {decides && buys && (
              <div className="pista-extra">
                <button
                  ref={buyButton}
                  type="button"
                  className="boton boton-ficha"
                  disabled={!started || team.tokens < price || session.busy}
                  onClick={() => setBuying(true)}
                >
                  Comprar esta canción <Precio n={price} />
                </button>
                {team.tokens < price ? (
                  <p className="nota">
                    Os falta{price - team.tokens === 1 ? '' : 'n'} {fichas(price - team.tokens)}.
                  </p>
                ) : (
                  !started && <p className="nota">Disponible cuando empiece a sonar.</p>
                )}
              </div>
            )}
            <Volumen />
          </div>
        </div>
      </div>

      <Linea
        team={team}
        teams={game.teams}
        choice={decides ? { value: gap, onChange: place.choose, legend: 'Elegid el hueco de la canción', tone: 'colocar' } : null}
        openGap={place.over}
        placed={
          gap &&
          (decides ? (
            <CartaOculta placed disabled={session.busy} dragging={drag.dragging} away={drag.away} style={drag.ghostStyle} {...drag.bind} />
          ) : (
            <CartaPuesta team={team} />
          ))
        }
        placedAt={gap}
        remote={place.remote}
        held={place.held}
        note={`${team.cards.length} de ${game.config.targetCards} cartas`}
      />

      <footer className="accion">
        <p role="status">
          {!decides ? (
            gap ? (
              <>
                {team.name} la {place.held ? 'lleva' : 'pone'} <b>{lowerFirst(gapLabel(team.cards, gap))}</b>.
              </>
            ) : (
              `${team.name} está pensando dónde va.`
            )
          ) : gap ? (
            <>
              Vuestra carta va <b>{lowerFirst(gapLabel(team.cards, gap))}</b>.{!started && ' Pulsad el disco para poder confirmar.'}
            </>
          ) : (
            'Arrastrad la carta entre dos de la línea, o elegid el sitio.'
          )}
        </p>
        {decides && (
          <button type="button" className="boton-principal" disabled={!gap || place.held || !started || session.busy} onClick={() => submit()}>
            <CheckIcon weight="bold" aria-hidden /> Confirmar
          </button>
        )}
      </footer>

      {buys && (
        <DialogoCompra
          buyer={buying ? team : null}
          cost={price}
          text="Os quedáis esta canción, ya colocada en su sitio, y termina vuestro turno."
          busy={session.busy}
          opener={buyButton}
          onBuy={() => void session.send({ type: 'BuyCard', teamId: team.id }).then(() => setBuying(false))}
          onClose={() => setBuying(false)}
        />
      )}
    </>
  );
}

interface EstadoProps {
  game: GameView;
  round: RoundView;
  clip: ClipView | null;
  clipName: ClipName;
  session: GameSession;
}

/** Una frase con lo que pasa en el disco y, si falla, la salida que hay. */
function EstadoAudio({ game, round, clip, clipName, session }: EstadoProps) {
  const { state } = usePlayer();

  if (state.status === 'error') {
    const giveUp = state.failures >= DEFINITIVE_FAILURES;
    const canReplace = giveUp && clipName === 'main' && game.phase === 'listening';
    return (
      <div className="aviso" role="alert">
        <p>
          {canReplace
            ? 'Este fragmento sigue sin sonar. Podéis cambiar de canción sin perder el turno ni fichas.'
            : giveUp
              ? 'La repetición no carga. Podéis seguir con lo que ya habéis oído.'
              : 'No se ha podido cargar el fragmento. Pulsad el disco para reintentar.'}
        </p>
        {canReplace && (
          <button type="button" className="boton" disabled={session.busy} onClick={() => void session.send({ type: 'ReplaceCard', reason: 'audio' })}>
            Cambiar canción por fallo de audio
          </button>
        )}
      </div>
    );
  }

  const text = (() => {
    if (state.status === 'loading') return 'Preparando el fragmento.';
    if (state.status === 'blocked') return 'El navegador pide otro toque. Pulsad el disco.';
    if (!clip) return '';
    if (state.status === 'playing') return `Suena ${clipTitle(clip)}.`;
    if (clip.status === 'in_progress') return 'Está en pausa. Pulsad el disco para seguir.';
    if (clip.status === 'ready') {
      if (round.replacements && clipName === 'main') return 'Canción nueva. El turno sigue siendo vuestro.';
      return `Va a sonar ${clipTitle(clip)}.`;
    }
    return clip.replaysLeft ? 'Podéis repetirla una vez antes de confirmar.' : 'Ya habéis usado la repetición.';
  })();

  return (
    <p className="entradilla" role="status">
      {round.hint?.refunded ? 'La parte icónica no carga. Os devolvemos la ficha y seguís con lo que habéis oído.' : text}
    </p>
  );
}
