import { ArrowLeftIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { DEFAULT_CLIP_SECONDS, DEFAULT_HINT_SECONDS, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS } from '@hitster/contracts';
import { useClient } from '../componentes/Cliente';
import { deliver } from '../partida/usePartida';
import { Galleta } from '../componentes/Galleta';
import { PruebaSonido } from '../componentes/PruebaSonido';
import { Volumen } from '../componentes/Volumen';
import type { AudioMode, CatalogInfo, YearRange } from '../contrato/tipos';
import { BADGES } from '../marca';

const MIN = 2;
const MAX = 6;

export interface Setup {
  teams: { name: string; badge: number }[];
  mode: AudioMode;
  /** `null` mientras la mesa no acote los años. */
  years: YearRange | null;
  clipSeconds: number;
  /** Lo que suena la parte icónica al pagarla. Solo en el modo Primeros segundos. */
  hintSeconds: number;
}

const initial: Setup = {
  teams: [
    { name: 'Equipo 1', badge: 0 },
    { name: 'Equipo 2', badge: 1 },
  ],
  mode: 'intro',
  years: null,
  clipSeconds: DEFAULT_CLIP_SECONDS,
  hintSeconds: DEFAULT_HINT_SECONDS,
};

const modes: { value: AudioMode; title: (seconds: number) => string; text: string }[] = [
  {
    value: 'intro',
    title: (seconds) => `Primeros ${seconds} s`,
    text: 'Suena el arranque de la canción. Por 1 ficha, también la parte icónica.',
  },
  {
    value: 'iconic',
    title: (seconds) => `${seconds} s icónicos`,
    text: 'Suena directamente la parte más reconocible. No hay pista extra.',
  },
];

/** Sin catálogo que consultar, el selector ofrece todos los años posibles. */
const FALLBACK_SPAN: YearRange = { from: 1950, to: new Date().getFullYear() };

const thousands = new Intl.NumberFormat('es-ES');

interface Props {
  previous: Setup | null;
  replacesSavedGame: boolean;
  onStart: (gameId: string) => void;
  onBack: () => void;
}

export function Configuracion({ previous, replacesSavedGame, onStart, onBack }: Props) {
  const client = useClient();
  const [setup, setSetup] = useState<Setup>({ ...initial, ...previous });
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  const [catalog, setCatalog] = useState<CatalogInfo | null>(null);
  const targetCards = 10;
  const warningSize = setup.teams.length + 3 * (targetCards - 1);

  // Años que tiene el catálogo, del más antiguo al más reciente.
  const span = useMemo<YearRange>(() => {
    const years = Object.keys(catalog?.byYear ?? {}).map(Number).filter(Number.isFinite);
    return years.length ? { from: Math.min(...years), to: Math.max(...years) } : FALLBACK_SPAN;
  }, [catalog]);
  const range = setup.years ?? span;
  const yearOptions = Array.from({ length: span.to - span.from + 1 }, (_, i) => span.from + i);
  const families = useMemo(() => {
    if (!catalog) return null;
    if (!setup.years || !Object.keys(catalog.byYear).length) return catalog.families;
    return Object.entries(catalog.byYear)
      .filter(([year]) => Number(year) >= range.from && Number(year) <= range.to)
      .reduce((total, [, count]) => total + count, 0);
  }, [catalog, setup.years, range.from, range.to]);
  // Con años elegidos también avisa de un rango vacío. Sin ellos, 0 es que no se pudo consultar.
  const shortCatalog = families !== null && (setup.years !== null || families > 0) && families < warningSize;

  const pickYears = (from: number, to: number) =>
    setSetup((s) => {
      const next = { from: Math.min(from, to), to: Math.max(from, to) };
      // El rango completo no se envía: así las canciones nuevas de otros años también entran.
      return { ...s, years: next.from === span.from && next.to === span.to ? null : next };
    });

  useEffect(() => {
    let alive = true;
    void client.catalog().then((info) => {
      if (alive) setCatalog(info);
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
      const created = await client.createGame({
        teams: setup.teams,
        mode: setup.mode,
        clipSeconds: setup.clipSeconds,
        ...(setup.mode === 'intro' ? { hintSeconds: setup.hintSeconds } : {}),
        ...(setup.years ? { years: setup.years } : {}),
      });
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
          <p className="nota">Seis equipos es el máximo.</p>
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
              <strong>{mode.title(setup.clipSeconds)}</strong>
              <span>{mode.text}</span>
              {/* La canción entera y el trozo que suena, más ancho cuantos más segundos. */}
              <svg viewBox="0 0 300 26" className="modo-esquema" role="img" aria-label={mode.value === 'intro' ? 'El corte empieza en el segundo cero' : 'El corte empieza en mitad de la canción'}>
                <rect y="9" width="300" height="8" rx="4" className="esquema-cancion" />
                <rect x={mode.value === 'intro' ? 0 : 168} width={18 + setup.clipSeconds * 1.8} height="26" rx="6" className="esquema-corte" />
              </svg>
            </label>
          ))}
        </fieldset>
        <fieldset className="config-segundos">
          <legend>Cuánto suena</legend>
          <Segundos
            id="segundos-cancion"
            label="Cada canción"
            value={setup.clipSeconds}
            onChange={(clipSeconds) => setSetup((s) => ({ ...s, clipSeconds }))}
          />
          {setup.mode === 'intro' && (
            <Segundos
              id="segundos-iconica"
              label="La parte icónica, al pagar 1 ficha"
              value={setup.hintSeconds}
              onChange={(hintSeconds) => setSetup((s) => ({ ...s, hintSeconds }))}
            />
          )}
        </fieldset>
        <fieldset className="config-anios">
          <legend>De qué años</legend>
          <div className="anios">
            <div className="campo">
              <label htmlFor="anio-desde">Desde</label>
              <select id="anio-desde" value={range.from} onChange={(e) => pickYears(Number(e.target.value), range.to)}>
                {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="anio-hasta">Hasta</label>
              <select id="anio-hasta" value={range.to} onChange={(e) => pickYears(range.from, Number(e.target.value))}>
                {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>
          </div>
          <p className="nota" aria-live="polite">
            {families === null
              ? 'Contando canciones…'
              : setup.years
                ? `${thousands.format(families)} canciones entre ${range.from} y ${range.to}.`
                : `Todos los años: ${thousands.format(families)} canciones.`}
          </p>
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
              ? `${setup.years ? `En esos años hay ${families}` : `Hay ${families}`} canciones. Con ${setup.teams.length} equipos conviene tener al menos ${warningSize} para que la partida no se quede corta.`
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

interface SegundosProps {
  id: string;
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}

/** Barra de 1 a 30 segundos. El valor se lee al lado y lo anuncia el lector de pantalla. */
function Segundos({ id, label, value, onChange }: SegundosProps) {
  const fill = ((value - MIN_CLIP_SECONDS) / (MAX_CLIP_SECONDS - MIN_CLIP_SECONDS)) * 100;
  return (
    <div className="segundos">
      <label htmlFor={id}>{label}</label>
      <div className="segundos-barra">
        <input
          id={id}
          type="range"
          min={MIN_CLIP_SECONDS}
          max={MAX_CLIP_SECONDS}
          step={1}
          value={value}
          aria-valuetext={`${value} ${value === 1 ? 'segundo' : 'segundos'}`}
          style={{ '--relleno': `${fill}%` } as CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <output htmlFor={id}>{value} s</output>
      </div>
    </div>
  );
}
