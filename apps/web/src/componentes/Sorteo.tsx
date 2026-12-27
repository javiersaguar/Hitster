import { ArrowCounterClockwiseIcon, CheckIcon, PlusIcon, ShuffleIcon, XIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useContext, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { music } from '../audio/musica';
import type { TeamSetup } from '../equipos';
import { badgeColor } from '../marca';
import { addPeople, members, removePerson, restart, savedDraw, saveDraw, settle, type Draw } from '../sorteo';
import { Dialogo } from './Dialogo';
import { Galleta } from './Galleta';
import { HostContext } from './Mandos';
import { Ruleta } from './Ruleta';

/** Lo que se queda señalado quien ha salido antes de irse de la ruleta. */
const SHOW_MS = 1_800;

interface Props {
  teams: readonly TeamSetup[];
  onDone: (teams: TeamSetup[]) => void;
}

/** Botón y ventana para repartir a la gente en los equipos con una ruleta. */
export function BotonSorteo({ teams, onDone }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialogo
      open={open}
      onOpenChange={setOpen}
      title="Sortear equipos"
      wide
      trigger={
        <button type="button" className="boton">
          <ShuffleIcon aria-hidden /> Sortear equipos
        </button>
      }
    >
      <Sorteo
        teams={teams}
        onDone={(next) => {
          onDone(next);
          setOpen(false);
        }}
      />
    </Dialogo>
  );
}

function Sorteo({ teams, onDone }: Props) {
  const host = useContext(HostContext);
  const [draw, setDraw] = useState<Draw>(() => savedDraw(teams.length));
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  // Quien acaba de salir sigue un momento en la ruleta, con los que había.
  const [landed, setLanded] = useState<{ name: string; team: number; names: string[] } | null>(null);
  const [showing, setShowing] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => saveDraw(draw), [draw]);
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setShowing(false), SHOW_MS);
    return () => clearTimeout(timer);
  }, [showing, landed]);

  const spinning = target !== null;
  const { waiting, drawn } = draw;
  const total = waiting.length + drawn.length;
  const missing = Math.max(0, teams.length - total);
  const done = !waiting.length && drawn.length > 0;
  const turn = teams[drawn.length % teams.length]!;
  const nameOf = (i: number) => teams[i]!.name || `Equipo ${i + 1}`;

  const add = (event: FormEvent) => {
    event.preventDefault();
    const next = addPeople(draw, text);
    setDraw(next.draw);
    setError(next.error);
    setText('');
    setShowing(false);
    input.current?.focus();
  };

  const spin = () => {
    setShowing(false);
    setLanded(null);
    setError(null);
    setTarget(Math.floor(Math.random() * waiting.length));
  };

  const stop = () => {
    const name = waiting[target!]!;
    setLanded({ name, team: drawn.length % teams.length, names: waiting });
    setShowing(true);
    setDraw(settle(draw, name));
    setTarget(null);
  };

  const again = () => {
    setLanded(null);
    setShowing(false);
    setDraw(restart(draw));
  };

  const status = spinning
    ? `¿Quién va con ${nameOf(drawn.length % teams.length)}?`
    : landed
      ? `${landed.name} va con ${nameOf(landed.team)}`
      : done
        ? 'Ya están los equipos'
        : missing
          ? total
            ? `Falta${missing > 1 ? 'n' : ''} ${missing} para llenar los equipos`
            : 'Meted los nombres de quienes juegan'
          : `Toca ${nameOf(drawn.length % teams.length)}: girad la ruleta`;

  return (
    <div className="sorteo">
      <div className="sorteo-ruleta">
        <Ruleta
          names={showing && landed ? landed.names : waiting}
          target={target}
          winner={showing && landed ? landed.name : null}
          label="Girar la ruleta"
          disabled={spinning || !waiting.length || missing > 0}
          onSpin={spin}
          onStop={stop}
          onTick={(last) => host && music.tick(last)}
        />
        <p className="sorteo-estado" role="status" data-sale={(!!landed && !spinning) || undefined}>
          {status}
        </p>
      </div>

      <div className="sorteo-lado">
        <form className="campo" onSubmit={add}>
          <label htmlFor="sorteo-nombre">Quién juega</label>
          <div className="sorteo-meter">
            <input
              id="sorteo-nombre"
              ref={input}
              value={text}
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Un nombre, o varios con comas"
              disabled={spinning}
              aria-invalid={!!error}
              aria-describedby={error ? 'sorteo-error' : undefined}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
            />
            <button type="submit" className="boton" disabled={spinning || !text.trim()}>
              <PlusIcon aria-hidden /> Meter
            </button>
          </div>
          {error && (
            <p className="campo-error" id="sorteo-error" role="alert">
              {error}
            </p>
          )}
        </form>

        <ul className="sorteo-equipos">
          {members(draw).map((people, i) => {
            const team = teams[i]!;
            return (
              <li key={team.badge} className={clsx(!done && !missing && team === turn && 'toca')} style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}>
                <Galleta badge={team.badge} />
                <div>
                  <b>{nameOf(i)}</b>
                  <p>{people.length ? people.join(', ') : 'Sin nadie todavía'}</p>
                </div>
              </li>
            );
          })}
        </ul>

        {waiting.length > 0 && (
          <section aria-label="En la ruleta">
            <h3>En la ruleta: {waiting.length}</h3>
            <ul className="sorteo-nombres">
              {waiting.map((name) => (
                <li key={name}>
                  <span>{name}</span>
                  <button type="button" aria-label={`Sacar a ${name}`} disabled={spinning} onClick={() => setDraw(removePerson(draw, name))}>
                    <XIcon aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="dialogo-botones">
        {drawn.length > 0 && (
          <button type="button" className="boton-plano" disabled={spinning} onClick={again}>
            <ArrowCounterClockwiseIcon aria-hidden /> Sortear otra vez
          </button>
        )}
        <button
          type="button"
          className="boton-principal"
          disabled={spinning || !done}
          onClick={() => onDone(teams.map((team, i) => ({ ...team, members: members(draw)[i]! })))}
        >
          <CheckIcon weight="bold" aria-hidden /> Usar estos equipos
        </button>
      </div>
    </div>
  );
}
