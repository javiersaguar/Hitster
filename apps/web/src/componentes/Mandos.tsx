import { DeviceMobileIcon } from '@phosphor-icons/react';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { renderSVG } from 'uqr';
import type { Host, HostState } from '../mandos/anfitrion';
import type { Seat } from '../mandos/protocolo';
import { Dialogo } from './Dialogo';

/** La pantalla que tiene la partida y el sonido. En un mando no hay. */
export const HostContext = createContext<Host | null>(null);

/** Sitio de este mando en la mesa. En la pantalla grande no hay: decide por cualquiera. */
export const SeatContext = createContext<Seat | null>(null);

/** Si este dispositivo decide por ese equipo o solo mira cómo lo hace. */
export function useDecides(teamId: string | undefined): boolean {
  const seat = useContext(SeatContext);
  return !seat || seat.kind === 'table' || seat.teamId === teamId;
}

const local = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/** URL que abre el mando. Si esta pantalla se abrió como localhost, se usa la IP de la red de casa. */
async function controllerUrl(room: string): Promise<string> {
  const path = `/#/mando/${room}`;
  if (!local(location.hostname)) return `${location.origin}${path}`;
  try {
    const { addresses } = (await fetch('/signal/direcciones').then((r) => r.json())) as { addresses: string[] };
    if (addresses[0]) return `${location.protocol}//${addresses[0]}${location.port ? `:${location.port}` : ''}${path}`;
  } catch {
    // Sin la lista se enseña la dirección tal cual: sirve en este mismo ordenador.
  }
  return `${location.origin}${path}`;
}

export const seatLabel = (seat: Seat, teams: { id: string; name: string }[]) =>
  seat.kind === 'table' ? 'Toda la mesa' : (teams.find((team) => team.id === seat.teamId)?.name ?? 'Un equipo');

/** Abre la sala y da la dirección del QR mientras se esté enseñando. */
export function useSala(host: Host | null, showing: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!showing || !host) return;
    let alive = true;
    void controllerUrl(host.open()).then((next) => alive && setUrl(next));
    host.attend(true);
    return () => {
      alive = false;
      host.attend(false);
    };
  }, [showing, host]);
  return url;
}

export const useHost = (host: Host | null): HostState => useSyncExternalStore(host?.subscribe ?? noop, host?.getState ?? empty);

export const Qr = ({ url }: { url: string }) => (
  <div className="mandos-qr" role="img" aria-label="Código QR para conectar un móvil" dangerouslySetInnerHTML={{ __html: renderSVG(url, { border: 2 }) }} />
);

/**
 * Botón para conectar móviles o tablets como mandos. El QR abre la app en el
 * móvil y lo une a esta pantalla; el sonido sigue saliendo de aquí.
 */
export function BotonMandos({ teams = [], className = 'boton-plano' }: { teams?: { id: string; name: string }[]; className?: string }) {
  const host = useContext(HostContext);
  const [open, setOpen] = useState(false);
  const url = useSala(host, open);
  const state = useHost(host);

  if (!host) return null;
  const count = state.controllers.length;

  return (
    <Dialogo
      open={open}
      onOpenChange={setOpen}
      title="Conectar mandos"
      trigger={
        <button type="button" className={className}>
          <DeviceMobileIcon aria-hidden /> <span>{count ? `Mandos (${count})` : 'Mandos'}</span>
        </button>
      }
    >
      <div className="mandos">
        <p>
          Escanead el código con la cámara del móvil o la tablet. Cada mando elige si es de toda la mesa o de un equipo. La música
          sigue sonando aquí.
        </p>
        {state.error ? (
          <p className="campo-error" role="alert">{state.error}</p>
        ) : url ? (
          <>
            <Qr url={url} />
            <p className="mandos-url">{url}</p>
          </>
        ) : (
          <p className="nota">Preparando el código…</p>
        )}
        <h3>{count ? 'Conectados' : 'Todavía no hay mandos'}</h3>
        {count > 0 && (
          <ul className="mandos-lista">
            {state.controllers.map((controller) => (
              <li key={controller.id}>
                <DeviceMobileIcon aria-hidden /> <b>{controller.name}</b> <span>{seatLabel(controller.seat, teams)}{controller.relayed && ', por internet'}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="nota">Mejor con los móviles en la misma wifi que esta pantalla: responden al instante.</p>
      </div>
    </Dialogo>
  );
}

const noop = () => () => undefined;
const emptyState: HostState = { room: null, controllers: [], error: null, lobby: null };
const empty = () => emptyState;
