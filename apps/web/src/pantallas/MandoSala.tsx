import { UsersThreeIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Galleta } from '../componentes/Galleta';
import { needsApp } from '../componentes/PantallaCompleta';
import { Rayos } from '../componentes/Rotulo';
import { MAX_NAME, nameProblem } from '../equipos';
import type { LobbyTeam } from '../mandos/protocolo';
import { badgeColor } from '../marca';

/** Lo que se espera sin teclear antes de enseñar el nombre en la tele. */
const TYPING_MS = 450;

interface Props {
  teams: LobbyTeam[];
  /** null si este móvil es de toda la mesa. */
  team: LobbyTeam | null;
  /** Equipos sin móvil, por su dibujo. */
  free: readonly number[];
  onRename: (name: string) => void;
}

const listed = new Intl.ListFormat('es', { type: 'conjunction' });

/** Los equipos que lleva este móvil además del suyo. */
function also(teams: readonly LobbyTeam[], team: LobbyTeam, free: readonly number[]): string | null {
  const others = teams.filter(({ badge }) => badge !== team.badge && free.includes(badge));
  if (!others.length) return null;
  if (others.length === teams.length - 1) return 'Lleváis todos los equipos mientras no entre otro móvil.';
  return `También lleváis ${listed.format(others.map(({ name }) => name))}, que no ${others.length === 1 ? 'tiene' : 'tienen'} móvil.`;
}

/** El móvil ya tiene equipo y espera a que la partida empiece en la tele. */
export function MandoSala({ teams, team, free, onRename }: Props) {
  const extra = team && also(teams, team, free);
  return (
    <main className="mando-conexion mando-sala" style={team ? ({ '--equipo': badgeColor(team.badge) } as CSSProperties) : undefined}>
      <Rayos />
      {team ? (
        <>
          <span className="mando-escudo">
            <span className="estallido" aria-hidden="true" />
            <Galleta badge={team.badge} />
          </span>
          <h1>{team.name || 'Vuestro equipo'}</h1>
          <Nombre key={team.id} teams={teams} team={team} onRename={onRename} />
        </>
      ) : (
        <>
          <UsersThreeIcon aria-hidden className="mando-icono" />
          <h1>Toda la mesa</h1>
        </>
      )}
      <p role="status">Ya estáis dentro. La partida empieza en la pantalla grande.{extra && ` ${extra}`}</p>
      {needsApp() && <p className="nota">Para verlo a pantalla completa, abrid la app HITSTER y tocad «Unirse con el QR».</p>}
    </main>
  );
}

/** El nombre se ve en la tele según se escribe. Si no vale, allí queda el anterior. */
function Nombre({ teams, team, onRename }: { teams: LobbyTeam[]; team: LobbyTeam; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const index = teams.indexOf(team);
  const problem = draft === null ? null : nameProblem(teams.map((other) => (other === team ? { ...team, name: draft } : other)), index);
  const pending = draft !== null && !problem && draft.trim() !== team.name;

  const save = useRef(onRename);
  save.current = onRename;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => save.current(draft!), TYPING_MS);
    return () => clearTimeout(timer);
  }, [pending, draft]);

  // Si el nombre cambia en la tele y aquí nadie está escribiendo, se ve el de la tele.
  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(null);
  }, [team.name]);

  return (
    <form
      className="campo"
      onSubmit={(event) => {
        event.preventDefault();
        input.current?.blur();
      }}
    >
      <label htmlFor="nombre-equipo">Nombre del equipo</label>
      <input
        ref={input}
        id="nombre-equipo"
        value={draft ?? team.name}
        maxLength={MAX_NAME}
        autoComplete="off"
        enterKeyHint="done"
        aria-invalid={!!problem}
        aria-describedby={problem ? 'nombre-problema' : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (pending) onRename(draft!);
          if (problem) setDraft(null);
        }}
      />
      {problem && <p className="campo-error" id="nombre-problema" role="alert">{problem}</p>}
    </form>
  );
}
