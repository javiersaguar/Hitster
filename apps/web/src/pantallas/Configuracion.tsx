import { ArrowLeftIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { useClient } from '../componentes/Cliente';
import { deliver } from '../partida/usePartida';
import { Galleta } from '../componentes/Galleta';
import { PruebaSonido } from '../componentes/PruebaSonido';
import { Volumen } from '../componentes/Volumen';
import type { AudioMode } from '../contrato/tipos';
import { BADGES } from '../marca';

const MIN = 2;
const MAX = 8;

export interface Setup {
  teams: { name: string; badge: number }[];
  mode: AudioMode;
}

const initial: Setup = {
  teams: [
    { name: 'Equipo 1', badge: 0 },
    { name: 'Equipo 2', badge: 1 },
  ],
  mode: 'intro',
};

const modes: { value: AudioMode; title: string; text: string }[] = [
  {
    value: 'intro',
    title: 'Primeros 10 s',
    text: 'Suena el arranque de la canción. Por 1 ficha, también la parte icónica.',
  },
  {
    value: 'iconic',
    title: '10 s icónicos',
    text: 'Suena directamente la parte más reconocible. No hay pista extra.',
  },
];

interface Props {
  previous: Setup | null;
  replacesSavedGame: boolean;
  onStart: (gameId: string) => void;
  onBack: () => void;
}

export function Configuracion({ previous, replacesSavedGame, onStart, onBack }: Props) {
  const client = useClient();
  const [setup, setSetup] = useState<Setup>(previous ?? initial);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [families, setFamilies] = useState<number | null>(null);
  const targetCards = 10;
  const warningSize = setup.teams.length + 3 * (targetCards - 1);
  const shortCatalog = families !== null && families > 0 && families < warningSize;

  useEffect(() => {
    let alive = true;
    void client.catalogFamilies().then((count) => {
      if (alive) setFamilies(count);
    });
    return () => {
      alive = false;
    };
  }, [client]);

  const names = setup.teams.map((t) => t.name.trim().toLowerCase());
  const problem = (i: number) =>
    !names[i] ? 'Escribid un nombre.' : names.indexOf(names[i]!) !== i ? 'Este nombre ya lo tiene otro equipo.' : null;
  const valid = setup.teams.every((_, i) => !problem(i));

  const rename = (i: number, name: string) =>
    setSetup((s) => ({ ...s, teams: s.teams.map((t, j) => (j === i ? { ...t, name } : t)) }));
  const remove = (i: number) => setSetup((s) => ({ ...s, teams: s.teams.filter((_, j) => j !== i) }));
  const add = () =>
    setSetup((s) => {
      const badge = BADGES.findIndex((_, b) => !s.teams.some((t) => t.badge === b));
      let n = s.teams.length + 1;
      while (s.teams.some((t) => t.name === `Equipo ${n}`)) n++;
      return { ...s, teams: [...s.teams, { name: `Equipo ${n}`, badge }] };
    });

  const start = async () => {
    setChecked(true);
    if (!valid || starting) return;
    setStarting(true);
    setError(null);
    try {
      const created = await client.createGame(setup);
      if (!created.ok) return setError(created.error.message);
      const { id, version } = created.game;
      const dealt = await deliver(client, id, { commandId: `inicio-${id}`, expectedVersion: version, command: { type: 'StartGame' } });
      if (!dealt.ok) return setError(dealt.error.message);
      onStart(id);
    } catch {
      setError('No se ha podido crear la partida. Probad otra vez.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <main className="configuracion">
      <header>
        <button type="button" className="boton-plano" onClick={onBack}>
          <ArrowLeftIcon aria-hidden /> <span>Inicio</span>
        </button>
        <h1 tabIndex={-1}>Preparad la mesa</h1>
      </header>

      <section className="config-equipos" aria-labelledby="titulo-equipos">
        <h2 id="titulo-equipos">Equipos</h2>
        <ul>
          {setup.teams.map((team, i) => {
            const message = checked ? problem(i) : null;
            return (
              <li key={team.badge}>
                <Galleta badge={team.badge} />
                <div className="campo">
                  <label htmlFor={`equipo-${team.badge}`}>Equipo {i + 1}</label>
                  <input
                    id={`equipo-${team.badge}`}
                    value={team.name}
                    maxLength={20}
                    autoComplete="off"
                    aria-invalid={!!message}
                    aria-describedby={message ? `error-${team.badge}` : undefined}
                    onChange={(e) => rename(i, e.target.value)}
                  />
                  {message && (
                    <p className="campo-error" id={`error-${team.badge}`}>
                      {message}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="boton-plano"
                  aria-label={`Quitar ${team.name || `equipo ${i + 1}`}`}
                  disabled={setup.teams.length <= MIN}
                  onClick={() => remove(i)}
                >
                  <TrashIcon aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {setup.teams.length < MAX ? (
          <button type="button" className="boton" onClick={add}>
            <PlusIcon aria-hidden /> Añadir equipo
          </button>
        ) : (
          <p className="nota">Ocho equipos es el máximo.</p>
        )}
      </section>

      <section className="config-modo">
        <fieldset>
          <legend>Qué vais a escuchar</legend>
          {modes.map((mode) => (
            <label key={mode.value} className="modo">
              <input
                type="radio"
                name="modo"
                value={mode.value}
                checked={setup.mode === mode.value}
                onChange={() => setSetup((s) => ({ ...s, mode: mode.value }))}
              />
              <strong>{mode.title}</strong>
              <span>{mode.text}</span>
              {/* La canción entera y el trozo de diez segundos que suena. */}
              <svg viewBox="0 0 300 26" className="modo-esquema" role="img" aria-label={mode.value === 'intro' ? 'El corte empieza en el segundo cero' : 'El corte empieza en mitad de la canción'}>
                <rect y="9" width="300" height="8" rx="4" className="esquema-cancion" />
                <rect x={mode.value === 'intro' ? 0 : 168} width="36" height="26" rx="6" className="esquema-corte" />
              </svg>
            </label>
          ))}
        </fieldset>
        <div className="config-sonido">
          <h2>Sonido</h2>
          <Volumen />
          <PruebaSonido />
        </div>
      </section>

      <footer className="accion">
        <p role={error ? 'alert' : 'status'} className={error ? 'campo-error' : undefined}>
          {error
            ?? (shortCatalog
              ? `Hay ${families} canciones. Con ${setup.teams.length} equipos conviene tener al menos ${warningSize} para que la partida no se quede corta.`
              : replacesSavedGame
                ? 'Al empezar se cierra la partida que teníais guardada.'
                : 'Cada equipo recibe 2 fichas y una carta.')}
        </p>
        <button type="button" className="boton-principal" disabled={starting} onClick={() => void start()}>
          Empezar
        </button>
      </footer>
    </main>
  );
}
