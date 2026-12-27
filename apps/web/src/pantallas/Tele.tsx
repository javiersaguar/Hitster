import { ArrowLeftIcon, ArrowRightIcon, DeviceMobileIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useContext, useEffect, type CSSProperties } from 'react';
import { Galleta } from '../componentes/Galleta';
import { HostContext, Qr, useHost, useSala } from '../componentes/Mandos';
import { usePaleta } from '../componentes/Paquetes';
import { BotonPantalla } from '../componentes/PantallaCompleta';
import { BotonSorteo } from '../componentes/Sorteo';
import { Rayos, Rotulo } from '../componentes/Rotulo';
import { addTeam, DEFAULT_TEAMS, MAX_TEAMS, MIN_TEAMS } from '../equipos';
import type { Controller } from '../mandos/anfitrion';
import type { LobbyTeam } from '../mandos/protocolo';
import { badgeColor } from '../marca';

const listed = new Intl.ListFormat('es', { type: 'conjunction' });
const moviles = (n: number) => `${n} ${n === 1 ? 'móvil' : 'móviles'}`;

/** Cómo va la sala, en una frase. Lo primero, lo que se está esperando. */
function summary(controllers: Controller[], teams: LobbyTeam[], free: readonly number[]): string {
  if (!controllers.length) return 'Mejor con los móviles en la misma wifi que esta pantalla: responden al instante.';
  const choosing = controllers.filter(({ seated }) => !seated).length;
  if (choosing) return `${moviles(choosing)} eligiendo equipo.`;
  const forAll = controllers.filter(({ seat }) => seat.kind === 'table').length;
  if (forAll) return `${moviles(forAll)} para toda la mesa.`;
  const missing = teams.filter(({ badge }) => free.includes(badge)).map(({ name }) => name);
  if (!missing.length) return 'Todos los equipos tienen su móvil.';
  if (controllers.length === 1) return 'Un móvil para todos los equipos. Si entra otro, cada uno lleva el suyo.';
  return missing.length === 1
    ? `${missing[0]} no tiene móvil: lo llevan los demás.`
    : `${listed.format(missing)} no tienen móvil: los llevan los demás.`;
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
  const { controllers, error, lobby, free } = useHost(host);
  const teams = lobby ?? [];
  usePaleta(null);

  useEffect(() => {
    if (host && !host.getState().lobby) host.setLobby(DEFAULT_TEAMS);
  }, [host]);

  // Con algún móvil dentro, los equipos que no tienen el suyo también están listos.
  const shared = controllers.some(({ seated }) => seated);
  const status = error ? 'También se puede jugar sin móviles, desde esta pantalla.' : summary(controllers, teams, free);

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
        <p className="entradilla">Escanead el código con la cámara o desde la app. Vale un móvil para todos o uno por equipo.</p>
        <ul>
          {teams.map((team) => (
            <li key={team.badge} data-dentro={team.phones > 0 || shared || undefined} style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}>
              <Galleta badge={team.badge} />
              <b>{team.name || 'Sin nombre'}</b>
              {!!team.members?.length && <span className="tele-integrantes">{team.members.join(', ')}</span>}
              <span className="tele-moviles">
                {(team.phones > 0 || shared) && <DeviceMobileIcon weight="fill" aria-hidden />}
                {team.phones ? moviles(team.phones) : shared ? 'Comparte móvil' : 'Sin móvil'}
              </span>
              {teams.length > MIN_TEAMS && (
                <button type="button" className="boton-plano" aria-label={`Quitar ${team.name}`} onClick={() => host?.setLobby(teams.filter(({ badge }) => badge !== team.badge))}>
                  <TrashIcon aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="equipos-botones">
          {teams.length < MAX_TEAMS && (
            <button type="button" className="boton" onClick={() => host?.setLobby(addTeam(teams))}>
              <PlusIcon aria-hidden /> Añadir equipo
            </button>
          )}
          {teams.length > 0 && <BotonSorteo teams={teams} onDone={(next) => host?.setLobby(next)} />}
        </div>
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
