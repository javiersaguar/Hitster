import { ArrowsClockwiseIcon, CrownSimpleIcon, MusicNotesIcon, PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { useEffect, useState, type CSSProperties } from 'react';
import { useWinnerMusic } from '../audio/useMusica';
import { Carta } from '../componentes/Carta';
import { Confeti } from '../componentes/Confeti';
import { FuegosArtificiales } from '../componentes/FuegosArtificiales';
import { Galleta } from '../componentes/Galleta';
import { Rayos, Rotulo } from '../componentes/Rotulo';
import { Titular } from '../componentes/Titular';
import { Volumen } from '../componentes/Volumen';
import { sinMovimiento } from '../componentes/Vuelo';
import type { GameView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { standings, teamFacts } from '../partida/resumen';

const how = {
  placement: 'La carta que faltaba llegó colocándola en su sitio.',
  challenge: 'La carta que faltaba llegó ganando un HITSTER.',
  purchase: 'La carta que faltaba llegó comprándola.',
};

/** Desde aquí el nombre ocupa varias líneas y va más pequeño, para dejar sitio a las cartas. */
const LONG_NAME = 12;

/** Lo que se ve el resumen de cada equipo antes de pasar al siguiente. */
const SUMMARY_MS = 8_000;

/** Columnas y filas de cartas, a lo ancho y a lo alto: hasta 10 y hasta 5 por fila. */
const layout = (n: number) => ({
  '--cols-ancho': Math.max(6, Math.min(10, n)),
  '--filas-ancho': Math.ceil(n / 10),
  '--cols-alto': 5,
  '--filas-alto': Math.ceil(n / 5),
});

/** Cabe en la pantalla sin deslizar: el ganador arriba, los resúmenes en medio y los botones siempre a la vista. */
export function Final({ game, onRematch, onExit }: { game: GameView; onRematch: () => void; onExit: () => void }) {
  const { outcome } = game;
  const winner = outcome?.kind === 'winner' ? game.teams.find((t) => t.id === outcome.teamId)! : null;
  const teams = standings(game);
  const [index, setIndex] = useState(0);
  const [turning, setTurning] = useState(true);
  const playing = useWinnerMusic(game);
  const song = winner?.cards.find((card) => card.id === playing);
  const team = teams[index]!;

  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % teams.length), SUMMARY_MS);
    return () => clearTimeout(timer);
  }, [turning, index, teams.length]);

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
        <div className="final-titulo" data-largo={(winner && winner.name.length > LONG_NAME) || undefined}>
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
            {outcome?.kind === 'winner'
              ? how[outcome.via]
              : `Nadie ha llegado a ${game.config.targetCards} cartas, así que la partida termina sin ganador.`}
          </p>
        </div>
      </header>

      <section
        key={team.id}
        className="final-resumen"
        aria-label={`Resumen de ${team.name}`}
        style={{ '--equipo': badgeColor(team.badge), ...layout(team.cards.length) } as CSSProperties}
      >
        <div className="final-equipo">
          <Galleta badge={team.badge} />
          <h2>{team.name}</h2>
          <span>
            {team.cards.length} de {game.config.targetCards} cartas
          </span>
        </div>
        <dl className="final-datos">
          {teamFacts(team).map(({ value, label }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <ol className="final-cartas" aria-label={`Línea de ${team.name}`}>
          {team.cards.map((card, i) => (
            <li key={card.id} data-suena={card.id === playing || undefined} style={{ '--i': i } as CSSProperties}>
              <Carta card={card} />
            </li>
          ))}
        </ol>
      </section>

      <nav className="final-paso" aria-label="Resumen de cada equipo">
        <button type="button" className="boton-plano" aria-label={turning ? 'Parar los resúmenes' : 'Pasar los resúmenes solos'} onClick={() => setTurning(!turning)}>
          {turning ? <PauseIcon weight="fill" aria-hidden /> : <PlayIcon weight="fill" aria-hidden />}
        </button>
        {teams.map((other, i) => (
          <button
            key={other.id}
            type="button"
            className="boton-plano"
            aria-label={`Ver el resumen de ${other.name}`}
            aria-current={i === index || undefined}
            onClick={() => {
              setIndex(i);
              setTurning(false);
            }}
          >
            <Galleta badge={other.badge} />
          </button>
        ))}
      </nav>

      <footer className="accion">
        <p key={song?.id}>
          {song && (
            <span className="final-suena">
              <MusicNotesIcon weight="fill" aria-hidden /> {song.title}, {song.artist}
            </span>
          )}
        </p>
        {winner && <Volumen />}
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
