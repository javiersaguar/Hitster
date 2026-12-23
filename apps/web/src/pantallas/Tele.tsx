import { ArrowLeftIcon, ArrowRightIcon, DeviceMobileIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useContext, useEffect, type CSSProperties } from 'react';
import { Galleta } from '../componentes/Galleta';
import { HostContext, Qr, useHost, useSala } from '../componentes/Mandos';
import { usePaleta } from '../componentes/Paquetes';
import { BotonPantalla } from '../componentes/PantallaCompleta';
import { Rayos, Rotulo } from '../componentes/Rotulo';
import { addTeam, DEFAULT_TEAMS, MAX_TEAMS, MIN_TEAMS } from '../equipos';
import type { Controller } from '../mandos/anfitrion';
import type { LobbyTeam } from '../mandos/protocolo';
import { badgeColor } from '../marca';

const listed = new Intl.ListFormat('es', { type: 'conjunction' });
const moviles = (n: number) => `${n} ${n === 1 ? 'móvil' : 'móviles'}`;

/** Cómo va la sala, en una frase. Lo primero, lo que se está esperando. */
function summary(controllers: Controller[], teams: LobbyTeam[]): string {
  if (!controllers.length) return 'Mejor con los móviles en la misma wifi que esta pantalla: responden al instante.';
  const choosing = controllers.filter(({ seated }) => !seated).length;
  if (choosing) return `${moviles(choosing)} eligiendo equipo.`;
  const forAll = controllers.filter(({ seat }) => seat.kind === 'table').length;
  if (forAll) return `${moviles(forAll)} para toda la mesa.`;
  const missing = teams.filter(({ phones }) => !phones).map(({ name }) => name);
  if (!missing.length) return 'Todos los equipos tienen su móvil.';
  const [subject, without] = missing.length === 1 ? ['Falta el móvil', 'él'] : ['Faltan los móviles', 'ellos'];
  return `${subject} de ${listed.format(missing)}. También se puede jugar sin ${without}.`;
}

interface Props {
  onBack: () => void;
  onReady: () => void;
}

/**
 * La sala, para jugar con esta pantalla de tele: el QR en grande y los equipos.
 * Cada móvil elige el suyo y le pone nombre antes de que empiece la partida.
 */
export function Tele({ onBack, onReady }: Props) {
  const host = useContext(HostContext);
  const url = useSala(host, true);
  const { controllers, error, lobby } = useHost(host);
  const teams = lobby ?? [];
  usePaleta(null);

  useEffect(() => {
    if (host && !host.getState().lobby) host.setLobby(DEFAULT_TEAMS);
  }, [host]);

  const status = error ? 'También se puede jugar sin móviles, desde esta pantalla.' : summary(controllers, teams);

  return (
    <main className="tele">
      <Rayos />
      <button
        type="button"
        className="boton-plano tele-volver"
        onClick={() => {
          // Sin móviles esperando, la sala se cierra al salir.
          if (!controllers.length) host?.setLobby(null);
          onBack();
        }}
      >
        <ArrowLeftIcon aria-hidden /> <span>Inicio</span>
      </button>
      <BotonPantalla className="boton-plano tele-completa" />

      <section className="tele-qr" aria-label="Código para conectar los móviles">
        <span className="estallido" aria-hidden="true" />
        {url && !error ? <Qr url={url} /> : <div className="mandos-qr tele-espera" aria-hidden="true" />}
        {error ? <p className="campo-error" role="alert">{error}</p> : <p className="mandos-url">{url ?? 'Preparando el código…'}</p>}
      </section>

      <section className="tele-equipos">
        <h1 tabIndex={-1}>
          <span className="solo-lector">Coged los móviles</span>
          <Rotulo text="Coged los móviles" />
        </h1>
        <p className="entradilla">Escanead el código con la cámara o desde la app, y elegid equipo. La música suena aquí.</p>
        <ul>
          {teams.map((team) => (
            <li key={team.badge} data-dentro={team.phones > 0 || undefined} style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}>
              <Galleta badge={team.badge} />
              <b>{team.name || 'Sin nombre'}</b>
              <span className="tele-moviles">
                {team.phones > 0 && <DeviceMobileIcon weight="fill" aria-hidden />}
                {team.phones ? moviles(team.phones) : 'Sin móvil'}
              </span>
              {teams.length > MIN_TEAMS && (
                <button type="button" className="boton-plano" aria-label={`Quitar ${team.name}`} onClick={() => host?.setLobby(teams.filter(({ badge }) => badge !== team.badge))}>
                  <TrashIcon aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        {teams.length < MAX_TEAMS && (
          <button type="button" className="boton" onClick={() => host?.setLobby(addTeam(teams))}>
            <PlusIcon aria-hidden /> Añadir equipo
          </button>
        )}
      </section>

      <footer className="accion">
        <p role="status">{status}</p>
        <button type="button" className="boton-principal" onClick={onReady}>
          Elegir canciones <ArrowRightIcon weight="bold" aria-hidden />
        </button>
      </footer>
    </main>
  );
}
