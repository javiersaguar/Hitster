import { ArrowLeftIcon, CheckIcon, MinusIcon, PlayIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useContext, useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  GENRES, MAX_CHALLENGE_SECONDS, MIN_CHALLENGE_SECONDS, DEFAULT_CLIP_SECONDS, DEFAULT_HINT_SECONDS, DEFAULT_STARTING_CARDS, DEFAULT_TARGET_CARDS, MAX_CLIP_SECONDS,
  MAX_FAME, MAX_STARTING_CARDS, MAX_TARGET_CARDS, MAX_TURN_SECONDS, MIN_CLIP_SECONDS, MIN_FAME, MIN_STARTING_CARDS, MIN_TARGET_CARDS, MIN_TURN_SECONDS,
} from '@hitster/contracts';
import { useClient } from '../componentes/Cliente';
import { deliver } from '../partida/usePartida';
import { Galleta } from '../componentes/Galleta';
import { HostContext, useHost } from '../componentes/Mandos';
import { SelectorPaquete, usePaleta } from '../componentes/Paquetes';
import { PruebaSonido } from '../componentes/PruebaSonido';
import { BotonSorteo } from '../componentes/Sorteo';
import { Volumen } from '../componentes/Volumen';
import type { AudioMode, CatalogInfo, FameRange, Genre, PackId, PurchaseTiming, YearRange } from '../contrato/tipos';
import { addTeam, DEFAULT_TEAMS, MAX_NAME, MAX_TEAMS, MIN_TEAMS, nameProblem, type TeamSetup } from '../equipos';

export interface Setup {
  teams: TeamSetup[];
  mode: AudioMode;
  /** `null` para jugar con todas las canciones. */
  pack: PackId | null;
  /** `null` mientras la mesa no acote los años. */
  years: YearRange | null;
  clipSeconds: number;
  /** Lo que suena la parte icónica al pagarla. Solo en el modo Primeros segundos. */
  hintSeconds: number;
  /** Segundos para decidir. `null` sin contador. */
  turnSeconds: number | null;
  /** Máximo para decir si se hace HITSTER. `null` sin límite. */
  challengeSeconds: number | null;
  /** Se puede pagar una pista sobre el año. */
  clues: boolean;
  /** `null` mientras salgan todos. Vacío si la mesa los ha desmarcado todos. */
  genres: Genre[] | null;
  /** `null` mientras la mesa no acote lo conocidas que son. */
  fame: FameRange | null;
  /** Cartas para ganar, contando las de salida. */
  targetCards: number;
  startingCards: number;
  purchaseTiming: PurchaseTiming;
}

const initial: Setup = {
  teams: DEFAULT_TEAMS,
  mode: 'intro',
  pack: null,
  years: null,
  clipSeconds: DEFAULT_CLIP_SECONDS,
  hintSeconds: DEFAULT_HINT_SECONDS,
  turnSeconds: null,
  challengeSeconds: null,
  clues: false,
  genres: null,
  fame: null,
  targetCards: DEFAULT_TARGET_CARDS,
  startingCards: DEFAULT_STARTING_CARDS,
  purchaseTiming: 'between_turns',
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

const purchases: { value: PurchaseTiming; title: string; text: string }[] = [
  {
    value: 'between_turns',
    title: 'Antes de cada turno',
    text: 'Cualquier equipo puede llevarse una carta sorpresa del mazo, ya colocada en su línea.',
  },
  {
    value: 'during_song',
    title: 'Mientras suena',
    text: 'Si el equipo del turno no se la sabe, se queda esa misma canción ya colocada y termina su turno.',
  },
];

/** Con lo que arranca el contador al activarlo. */
const SUGGESTED_TURN_SECONDS = 60;
const SUGGESTED_CHALLENGE_SECONDS = 10;
const TURN_STEP = 5;

const tiempo = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes && `${minutes} min`, rest && `${rest} s`].filter(Boolean).join(' ');
};

const cartas = (n: number) => `${n} ${n === 1 ? 'carta' : 'cartas'}`;

/** Qué significa cada tramo del índice, para leerlo junto a las barras. */
const fameText = (n: number) =>
  n <= 2 ? 'casi nadie la recuerda' : n <= 4 ? 'para entendidos' : n <= 6 ? 'le suena a bastante gente' : n <= 8 ? 'muy conocida' : 'la conoce casi todo el mundo';

/** Sin catálogo que consultar, el selector ofrece todos los años posibles. */
const FALLBACK_SPAN: YearRange = { from: 1950, to: new Date().getFullYear() };

const thousands = new Intl.NumberFormat('es-ES');

interface Props {
  previous: Setup | null;
  replacesSavedGame: boolean;
  onStart: (gameId: string, setup: Setup) => void;
  /** A dónde lleva el botón de volver. */
  backTo: string;
  /** Se devuelve lo elegido por si solo se vuelve un momento a la sala. */
  onBack: (setup: Setup) => void;
}

export function Configuracion({ previous, replacesSavedGame, onStart, backTo, onBack }: Props) {
  const client = useClient();
  const [setup, setSetup] = useState<Setup>({ ...initial, ...previous });
  // Si se viene de la sala, los equipos son los suyos: los móviles también les cambian el nombre.
  const host = useContext(HostContext);
  const { lobby } = useHost(host);
  const teams: TeamSetup[] = lobby ?? setup.teams;
  const setTeams = (next: TeamSetup[]) => (lobby ? host!.setLobby(next) : setSetup((s) => ({ ...s, teams: next })));
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [starting, setStarting] = useState(false);
  // Los años, los géneros y el índice se cuentan dentro del paquete elegido.
  const [catalogs, setCatalogs] = useState<Partial<Record<PackId | 'todo', CatalogInfo>>>({});
  const { pack } = setup;
  const whole = catalogs.todo ?? null;
  const catalog = catalogs[pack ?? 'todo'] ?? null;
  usePaleta(pack);
  const { targetCards, startingCards } = setup;
  // Si la meta baja, la ventaja se recorta para que nadie empiece habiendo ganado.
  const maxHeadStart = targetCards - 1 - startingCards;
  const headStart = (team: TeamSetup) => Math.min(team.headStart ?? 0, maxHeadStart);
  const ahead = teams.filter((team) => headStart(team) > 0);
  const warningSize = teams.length * startingCards + ahead.reduce((total, team) => total + headStart(team), 0) + 3 * (targetCards - startingCards);

  // Años que tiene el catálogo, del más antiguo al más reciente.
  const span = useMemo<YearRange>(() => {
    const years = Object.keys(whole?.byYear ?? {}).map(Number).filter(Number.isFinite);
    return years.length ? { from: Math.min(...years), to: Math.max(...years) } : FALLBACK_SPAN;
  }, [whole]);
  const range = setup.years ?? span;
  const yearOptions = Array.from({ length: span.to - span.from + 1 }, (_, i) => span.from + i);
  // Canciones de unos recuentos por año que caen dentro de los años elegidos.
  const sumYears = (counts: Record<string, number> | undefined) =>
    Object.entries(counts ?? {})
      .filter(([year]) => !setup.years || (Number(year) >= range.from && Number(year) <= range.to))
      .reduce((total, [, count]) => total + count, 0);
  // Con el índice acotado, los recuentos salen de sus filas y no de las generales.
  const sumFame = (genre?: Genre) =>
    Object.entries(catalog?.byFame ?? {})
      .filter(([value]) => setup.fame && Number(value) >= setup.fame.from && Number(value) <= setup.fame.to)
      .flatMap(([, genres]) => (genre ? [genres[genre]] : Object.values(genres)))
      .reduce((total, years) => total + sumYears(years), 0);
  const byGenre = (genre: Genre) => (catalog ? (setup.fame ? sumFame(genre) : sumYears(catalog.byGenreYear[genre])) : null);
  const families = useMemo(() => {
    if (!catalog) return null;
    if (setup.genres) return setup.genres.reduce((total, genre) => total + (byGenre(genre) ?? 0), 0);
    if (setup.fame) return sumFame();
    if (!setup.years || !Object.keys(catalog.byYear).length) return catalog.families;
    return sumYears(catalog.byYear);
    // Las sumas solo dependen de los años y del índice, que ya están en la lista.
  }, [catalog, setup.years, setup.genres, setup.fame, range.from, range.to]);
  const narrowed = pack !== null || setup.years !== null || setup.genres !== null || setup.fame !== null;
  // Con años elegidos también avisa de un rango vacío. Sin ellos, 0 es que no se pudo consultar.
  const shortCatalog = families !== null && (narrowed || families > 0) && families < warningSize;
  const noGenre = setup.genres?.length === 0;

  const toggleGenre = (genre: Genre) =>
    setSetup((s) => {
      const current = s.genres ?? [...GENRES];
      const next = current.includes(genre) ? current.filter((g) => g !== genre) : [...current, genre];
      // Con todos marcados no se envía filtro: así entran también las canciones sin género.
      return { ...s, genres: next.length === GENRES.length ? null : GENRES.filter((g) => next.includes(g)) };
    });

  const pickYears = (from: number, to: number) =>
    setSetup((s) => {
      const next = { from: Math.min(from, to), to: Math.max(from, to) };
      // El rango completo no se envía: así las canciones nuevas de otros años también entran.
      return { ...s, years: next.from === span.from && next.to === span.to ? null : next };
    });

  const fame = setup.fame ?? { from: MIN_FAME, to: MAX_FAME };
  const pickFame = (from: number, to: number) =>
    // El tramo completo no se envía: así entran también las canciones sin índice.
    setSetup((s) => ({ ...s, fame: from === MIN_FAME && to === MAX_FAME ? null : { from, to } }));

  useEffect(() => {
    let alive = true;
    for (const id of pack ? [null, pack] : [null]) {
      if (catalogs[id ?? 'todo']) continue;
      void client.catalog(id).then((info) => alive && setCatalogs((known) => ({ ...known, [id ?? 'todo']: info })));
    }
    return () => {
      alive = false;
    };
    // Cada paquete se consulta una vez: lo ya contado no vuelve a pedirse.
  }, [client, pack]);

  const valid = teams.every((_, i) => !nameProblem(teams, i)) && !noGenre;
  const giveCards = (i: number, by: number) => setTeams(teams.map((team, j) => (j === i ? { ...team, headStart: headStart(team) + by } : team)));
  const renameTeam = (i: number, name: string) => setTeams(teams.map((team, j) => (j === i ? { ...team, name } : team)));

  const start = async () => {
    setChecked(true);
    if (!valid || starting) return;
    setStarting(true);
    setError(null);
    try {
      const created = await client.createGame({
        teams: teams.map((team) => ({ name: team.name, badge: team.badge, ...(headStart(team) && { headStart: headStart(team) }) })),
        mode: setup.mode,
        ...(pack ? { pack } : {}),
        clipSeconds: setup.clipSeconds,
        targetCards,
        startingCards,
        purchaseTiming: setup.purchaseTiming,
        ...(setup.mode === 'intro' ? { hintSeconds: setup.hintSeconds } : {}),
        ...(setup.turnSeconds ? { turnSeconds: setup.turnSeconds } : {}),
        ...(setup.challengeSeconds ? { challengeSeconds: setup.challengeSeconds } : {}),
        ...(setup.clues ? { clues: true } : {}),
        ...(setup.years ? { years: setup.years } : {}),
        ...(setup.genres?.length ? { genres: setup.genres } : {}),
        ...(setup.fame ? { fame: setup.fame } : {}),
      });
      if (!created.ok) return setError(created.error.message);
      const { id, version } = created.game;
      const dealt = await deliver(client, id, { commandId: `inicio-${id}`, expectedVersion: version, command: { type: 'StartGame' } });
      if (!dealt.ok) return setError(dealt.error.message);
      onStart(id, { ...setup, teams });
    } catch {
      setError('No se ha podido crear la partida. Probad otra vez.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <main className="configuracion">
      <header>
        <button type="button" className="boton-plano" onClick={() => onBack({ ...setup, teams })}>
          <ArrowLeftIcon aria-hidden /> <span>{backTo}</span>
        </button>
        <h1 tabIndex={-1}>Preparad la mesa</h1>
      </header>

      <SelectorPaquete value={pack} catalog={whole} onChange={(next) => setSetup((s) => ({ ...s, pack: next }))} />

      <div className="config-mesa">
        <section className="config-equipos" aria-labelledby="titulo-equipos">
          <h2 id="titulo-equipos">Equipos</h2>
          <ul>
            {teams.map((team, i) => {
              const message = checked ? nameProblem(teams, i) : null;
              return (
                <li key={team.badge}>
                  <Galleta badge={team.badge} />
                  <div className="campo">
                    <label htmlFor={`equipo-${team.badge}`}>Equipo {i + 1}</label>
                    <input
                      id={`equipo-${team.badge}`}
                      value={team.name}
                      maxLength={MAX_NAME}
                      autoComplete="off"
                      aria-invalid={!!message}
                      aria-describedby={message ? `error-${team.badge}` : undefined}
                      onChange={(e) => renameTeam(i, e.target.value)}
                    />
                    {!!team.members?.length && <p className="integrantes">{team.members.join(', ')}</p>}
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
                    disabled={teams.length <= MIN_TEAMS}
                    onClick={() => setTeams(teams.filter((_, j) => j !== i))}
                  >
                    <TrashIcon aria-hidden />
                  </button>
                  <div className="ventaja" role="group" aria-label={`Ventaja de ${team.name || `equipo ${i + 1}`}`}>
                    <button type="button" className="boton" aria-label="Una carta menos" disabled={!headStart(team)} onClick={() => giveCards(i, -1)}>
                      <MinusIcon weight="bold" aria-hidden />
                    </button>
                    <output data-con={headStart(team) > 0 || undefined}>{headStart(team) ? `+${cartas(headStart(team))} de ventaja` : 'Sin ventaja'}</output>
                    <button type="button" className="boton" aria-label="Una carta más" disabled={headStart(team) >= maxHeadStart} onClick={() => giveCards(i, 1)}>
                      <PlusIcon weight="bold" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="equipos-botones">
            {teams.length < MAX_TEAMS && (
              <button type="button" className="boton" onClick={() => setTeams(addTeam(teams))}>
                <PlusIcon aria-hidden /> Añadir equipo
              </button>
            )}
            <BotonSorteo teams={teams} onDone={setTeams} />
          </div>
          {teams.length >= MAX_TEAMS && <p className="nota">Seis equipos es el máximo.</p>}
        </section>

        <section className="config-cartas" aria-label="Cartas">
          <fieldset>
            <legend>Cuántas cartas</legend>
            <Barra
              id="cartas-ganar"
              label="Para ganar"
              min={MIN_TARGET_CARDS}
              max={MAX_TARGET_CARDS}
              value={targetCards}
              text={cartas(targetCards)}
              // Las de salida bajan si la meta las alcanza.
              onChange={(next) => setSetup((s) => ({ ...s, targetCards: next, startingCards: Math.min(s.startingCards, next - 1) }))}
            />
            <Barra
              id="cartas-salida"
              label="Con las que empieza cada equipo"
              min={MIN_STARTING_CARDS}
              max={Math.min(MAX_STARTING_CARDS, targetCards - 1)}
              value={startingCards}
              text={cartas(startingCards)}
              onChange={(next) => setSetup((s) => ({ ...s, startingCards: next }))}
            />
          </fieldset>
          <fieldset>
            <legend>Cuándo se compra carta</legend>
            {purchases.map((option) => (
              <label key={option.value} className="modo">
                <input
                  type="radio"
                  name="compra"
                  value={option.value}
                  checked={setup.purchaseTiming === option.value}
                  onChange={() => setSetup((s) => ({ ...s, purchaseTiming: option.value }))}
                />
                <strong>{option.title}</strong>
                <span>{option.text}</span>
              </label>
            ))}
            <p className="nota">Comprar cuesta 2 fichas.</p>
          </fieldset>
        </section>
      </div>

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
          <Barra
            id="segundos-cancion"
            label="Cada canción"
            {...segundos(setup.clipSeconds)}
            onChange={(clipSeconds) => setSetup((s) => ({ ...s, clipSeconds }))}
          />
          {setup.mode === 'intro' && (
            <Barra
              id="segundos-iconica"
              label="La parte icónica, al pagar 1 ficha"
              {...segundos(setup.hintSeconds)}
              onChange={(hintSeconds) => setSetup((s) => ({ ...s, hintSeconds }))}
            />
          )}
        </fieldset>
        <fieldset className="config-segundos">
          <legend>Tiempo por ronda</legend>
          <label className="interruptor">
            <input
              type="checkbox"
              checked={setup.turnSeconds !== null}
              onChange={(e) => setSetup((s) => ({ ...s, turnSeconds: e.target.checked ? SUGGESTED_TURN_SECONDS : null }))}
            />
            <span>Jugar con contador</span>
          </label>
          {setup.turnSeconds !== null && (
            <Barra
              id="segundos-turno"
              label="Para colocar la carta"
              min={MIN_TURN_SECONDS}
              max={MAX_TURN_SECONDS}
              step={TURN_STEP}
              value={setup.turnSeconds}
              text={tiempo(setup.turnSeconds)}
              onChange={(turnSeconds) => setSetup((s) => ({ ...s, turnSeconds }))}
            />
          )}
          <p className="nota">
            {setup.turnSeconds === null
              ? 'Sin contador, cada equipo se toma el tiempo que quiera.'
              : 'Empieza al terminar la canción. Al acabarse, la carta se queda donde esté; si no está puesta, se pierde el turno. Quien acepta un HITSTER tiene lo mismo para elegir sitio.'}
          </p>
        </fieldset>
        <fieldset className="config-segundos">
          <legend>Tiempo para el HITSTER</legend>
          <label className="interruptor">
            <input
              type="checkbox"
              checked={setup.challengeSeconds !== null}
              onChange={(e) => setSetup((s) => ({ ...s, challengeSeconds: e.target.checked ? SUGGESTED_CHALLENGE_SECONDS : null }))}
            />
            <span>Poner límite para decidirlo</span>
          </label>
          {setup.challengeSeconds !== null && (
            <Barra
              id="segundos-hitster"
              label="Para decir sí o no"
              min={MIN_CHALLENGE_SECONDS}
              max={MAX_CHALLENGE_SECONDS}
              step={TURN_STEP}
              value={setup.challengeSeconds}
              text={tiempo(setup.challengeSeconds)}
              onChange={(challengeSeconds) => setSetup((s) => ({ ...s, challengeSeconds }))}
            />
          )}
          <p className="nota">
            {setup.challengeSeconds !== null
              ? 'Cada rival tiene ese tiempo para decir sí o no. Si se acaba, es un no y no gasta ficha.'
              : 'Sin límite, cada rival se lo piensa lo que quiera.'}
          </p>
        </fieldset>
        <fieldset className="config-segundos">
          <legend>Pista del año</legend>
          <label className="interruptor">
            <input type="checkbox" checked={setup.clues} onChange={(e) => setSetup((s) => ({ ...s, clues: e.target.checked }))} />
            <span>Jugar con pistas</span>
          </label>
          <p className="nota">
            Por 1 ficha, el equipo del turno ve algo que pasó el año de la canción: un disco, una película, un partido… Una por turno.
          </p>
        </fieldset>
        <fieldset className="config-segundos">
          <legend>Cómo de conocidas</legend>
          <Barra
            id="fama-minimo"
            label="Como mínimo"
            min={MIN_FAME}
            max={MAX_FAME}
            value={fame.from}
            text={String(fame.from)}
            spoken={`${fame.from} de ${MAX_FAME}: ${fameText(fame.from)}`}
            onChange={(from) => pickFame(from, Math.max(from, fame.to))}
          />
          <Barra
            id="fama-maximo"
            label="Como máximo"
            min={MIN_FAME}
            max={MAX_FAME}
            value={fame.to}
            text={String(fame.to)}
            spoken={`${fame.to} de ${MAX_FAME}: ${fameText(fame.to)}`}
            onChange={(to) => pickFame(Math.min(fame.from, to), to)}
          />
          <p className="nota" aria-live="polite">
            {setup.fame
              ? `${fame.from === fame.to ? `Solo ${fame.from}: ${fameText(fame.from)}` : `De ${fame.from} (${fameText(fame.from)}) a ${fame.to} (${fameText(fame.to)})`}.${families === null ? '' : ` ${thousands.format(families)} canciones.`}`
              : 'Según lo conocidas que son en España: 0, casi nadie la recuerda; 10, la conoce casi todo el mundo.'}
          </p>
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
              : setup.genres
                ? `${thousands.format(families)} canciones de esos géneros${setup.years ? ` entre ${range.from} y ${range.to}` : ''}.`
                : setup.years
                  ? `${thousands.format(families)} canciones entre ${range.from} y ${range.to}.`
                  : setup.fame
                    ? `Todos los años, con ese grado de conocidas: ${thousands.format(families)} canciones.`
                    : `Todos los años: ${thousands.format(families)} canciones.`}
          </p>
        </fieldset>
        <fieldset className="config-generos" aria-describedby={noGenre && checked ? 'error-generos' : undefined}>
          <legend>Qué géneros</legend>
          <div className="generos">
            {GENRES.map((genre) => {
              const on = setup.genres?.includes(genre) ?? true;
              const count = byGenre(genre);
              return (
                <label key={genre} className="genero">
                  <input type="checkbox" checked={on} onChange={() => toggleGenre(genre)} />
                  <span>
                    {on && <CheckIcon weight="bold" aria-hidden />}
                    {genre}
                    {count !== null && <small aria-label={`${count} canciones`}>{count}</small>}
                  </span>
                </label>
              );
            })}
          </div>
          {setup.genres && (
            <button type="button" className="boton-plano" onClick={() => setSetup((s) => ({ ...s, genres: null }))}>
              Marcar todos
            </button>
          )}
          {noGenre && (
            <p className="campo-error" id="error-generos" role={checked ? 'alert' : undefined}>
              Marcad al menos un género.
            </p>
          )}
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
              ? `${pack || setup.genres || setup.fame ? `Con esa selección hay ${families}` : setup.years ? `En esos años hay ${families}` : `Hay ${families}`} canciones. Con ${teams.length} equipos conviene tener al menos ${warningSize} para que la partida no se quede corta.`
              : replacesSavedGame
                ? 'Al empezar se cierra la partida que teníais guardada.'
                : `Cada equipo recibe 2 fichas y ${startingCards === 1 ? 'una carta' : cartas(startingCards)}. ${ahead.map((team) => `${team.name}, ${headStart(team)} más. `).join('')}Gana el primero que reúna ${targetCards}.`)}
        </p>
        <button type="button" className="boton-principal" disabled={starting} onClick={() => void start()}>
          <PlayIcon weight="fill" aria-hidden /> Empezar
        </button>
      </footer>
    </main>
  );
}

const segundos = (value: number) => ({
  min: MIN_CLIP_SECONDS,
  max: MAX_CLIP_SECONDS,
  value,
  text: `${value} s`,
  spoken: `${value} ${value === 1 ? 'segundo' : 'segundos'}`,
});

interface BarraProps {
  id: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  /** El valor que se lee al lado de la barra. */
  text: string;
  /** Lo que anuncia el lector de pantalla, si no es lo mismo. */
  spoken?: string;
  onChange: (value: number) => void;
}

/** Barra de números enteros con su valor al lado. */
function Barra({ id, label, min, max, step = 1, value, text, spoken = text, onChange }: BarraProps) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div className="segundos">
      <label htmlFor={id}>{label}</label>
      <div className="segundos-barra">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={spoken}
          style={{ '--relleno': `${fill}%` } as CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <output htmlFor={id}>{text}</output>
      </div>
    </div>
  );
}
