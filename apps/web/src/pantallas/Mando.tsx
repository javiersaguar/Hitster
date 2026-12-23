import { DeviceMobileIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { App } from '../App';
import { forwardClipChoice, replacePlayer } from '../audio/useReproductor';
import { askCoversWith } from '../caratulas';
import { Galleta } from '../componentes/Galleta';
import { seatLabel } from '../componentes/Mandos';
import { Rayos } from '../componentes/Rotulo';
import { badgeColor } from '../marca';
import { connectToHost, type Link } from '../mandos/enlace';
import { RemoteClient, RemotePlayer } from '../mandos/mando';
import type { Seat, ToController, ToHost } from '../mandos/protocolo';

/** El mando recuerda su sala y su sitio: recargar la página no lo desconecta de la mesa. */
export const CONTROLLER_KEY = 'hitster.mando';

interface Saved {
  room: string;
  seat?: Seat;
}

export const savedController = (): Saved | null => {
  try {
    return JSON.parse(sessionStorage.getItem(CONTROLLER_KEY) ?? 'null') as Saved | null;
  } catch {
    return null;
  }
};

const remember = (saved: Saved | null) =>
  saved ? sessionStorage.setItem(CONTROLLER_KEY, JSON.stringify(saved)) : sessionStorage.removeItem(CONTROLLER_KEY);

type Status =
  | { kind: 'connecting' }
  | { kind: 'failed'; message: string }
  | { kind: 'connected'; client: RemoteClient }
  | { kind: 'lost'; client: RemoteClient };

/**
 * Un móvil o una tablet que maneja la partida de otra pantalla. Aquí se toca;
 * allí se ve en grande y suena.
 */
export function Mando({ room }: { room: string }) {
  const [status, setStatus] = useState<Status>({ kind: 'connecting' });
  const [seat, setSeat] = useState<Seat | null>(savedController()?.room === room ? (savedController()?.seat ?? null) : null);
  const [notice, setNotice] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);
  const connect = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    // Si el efecto se deshace (otro intento, o el doble montaje de desarrollo), esa conexión se cierra.
    let cancelled = false;
    let link: Link | null = null;
    setStatus({ kind: 'connecting' });
    void (async () => {
      try {
        link = await connectToHost(room);
        const welcome = await new Promise<Extract<ToController, { t: 'welcome' }>>((done) =>
          link!.onMessage((message) => (message as ToController).t === 'welcome' && done(message as Extract<ToController, { t: 'welcome' }>)),
        );
        if (cancelled) return link.close();
        const open = link;
        const player = new RemotePlayer(welcome.player);
        player.attach((intent) => open.send({ t: 'player', intent } satisfies ToHost));
        replacePlayer(player);
        forwardClipChoice((roundId, clip, play) => player.choose(roundId, clip, play));
        const client = new RemoteClient(open, welcome, player, setNotice);
        askCoversWith((path) => client.cover(path));
        open.onClose(() => !cancelled && setStatus({ kind: 'lost', client }));
        setStatus({ kind: 'connected', client });
      } catch (error) {
        if (!cancelled) setStatus({ kind: 'failed', message: error instanceof Error ? error.message : 'No se ha podido conectar.' });
      }
    })();
    return () => {
      cancelled = true;
      link?.close();
    };
  }, [room, attempt]);

  // El móvil se bloquea o cambia de red a menudo: en cuanto se vuelve a mirar, se reconecta solo.
  const broken = status.kind === 'lost' || status.kind === 'failed';
  const dropped = status.kind === 'lost';
  useEffect(() => {
    if (!broken) return;
    const retry = () => !document.hidden && connect();
    document.addEventListener('visibilitychange', retry);
    const timer = dropped ? setTimeout(retry, 800) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', retry);
      clearTimeout(timer);
    };
  }, [broken, dropped, connect]);

  const client = status.kind === 'connected' || status.kind === 'lost' ? status.client : null;

  // Al conectar, la pantalla sabe qué sitio ocupa este mando, y el mando va a la partida en curso.
  useEffect(() => {
    if (status.kind !== 'connected' || !seat) return;
    status.client.sit(seat, '');
    const game = status.client.current();
    if (game && game.phase !== 'finished') location.hash = `#/partida/${game.id}`;
    else if (location.hash.startsWith('#/mando/')) location.hash = '#/';
  }, [status, seat]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3_500);
    return () => clearTimeout(timer);
  }, [notice]);

  const choose = (next: Seat) => {
    setSeat(next);
    remember({ room, seat: next });
  };

  const leave = () => {
    remember(null);
    location.replace('/#/');
    location.reload();
  };

  if (status.kind === 'connecting') {
    return (
      <main className="vacio mando-conexion" aria-busy="true">
        <Rayos />
        <DeviceMobileIcon aria-hidden className="mando-icono" />
        <h1>Conectando con la pantalla…</h1>
        <p className="nota">Puede tardar unos segundos.</p>
      </main>
    );
  }
  if (status.kind === 'failed') {
    return (
      <main className="vacio mando-conexion">
        <Rayos />
        <h1>No se ha podido conectar</h1>
        <p role="alert">{status.message}</p>
        <div className="inicio-botones">
          <button type="button" className="boton-principal" onClick={connect}>Reintentar</button>
          <button type="button" className="boton" onClick={leave}>Usar este dispositivo solo</button>
        </div>
      </main>
    );
  }

  const teams = client!.current()?.teams ?? [];
  if (!seat) {
    return (
      <main className="vacio mando-conexion">
        <Rayos />
        <h1>¿Quién lleva este mando?</h1>
        <p className="nota">Toda la mesa puede tocarlo todo. Un equipo solo decide en su turno y en sus desafíos.</p>
        <ul className="mando-sitios">
          <li>
            <button type="button" className="boton-principal" onClick={() => choose({ kind: 'table' })}>
              <UsersThreeIcon aria-hidden /> <span>Toda la mesa</span>
            </button>
          </li>
          {teams.map((team) => (
            <li key={team.id}>
              <button
                type="button"
                className="boton mando-equipo"
                style={{ '--equipo': badgeColor(team.badge) } as CSSProperties}
                onClick={() => choose({ kind: 'team', teamId: team.id })}
              >
                <Galleta badge={team.badge} /> <span>{team.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {!teams.length && <p className="nota">Cuando empiece la partida podréis elegir un equipo.</p>}
      </main>
    );
  }

  return (
    <>
      <div className="mando-barra" role="status">
        <DeviceMobileIcon aria-hidden />
        <span>
          Mando de <b>{seatLabel(seat, teams)}</b>
        </span>
        <button type="button" className="boton-plano" onClick={() => setSeat(null)}>Cambiar</button>
      </div>
      {notice && <p className="mando-aviso" role="alert">{notice}</p>}
      {status.kind === 'lost' && (
        <div className="aviso mando-perdido" role="alert">
          <p>Se ha perdido la conexión con la pantalla.</p>
          <button type="button" className="boton" onClick={connect}>Volver a conectar</button>
        </div>
      )}
      <App client={client!} controller />
    </>
  );
}
