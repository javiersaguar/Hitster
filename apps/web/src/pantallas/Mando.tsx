import { DeviceMobileIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { App } from '../App';
import { forwardClipChoice, replacePlayer } from '../audio/useReproductor';
import { askCoversWith } from '../caratulas';
import { Galleta } from '../componentes/Galleta';
import { SeatContext, seatLabel } from '../componentes/Mandos';
import { BotonPantalla, fillPhone } from '../componentes/PantallaCompleta';
import { Rayos } from '../componentes/Rotulo';
import { lowerFirst } from '../contrato/huecos';
import { badgeColor } from '../marca';
import { connectToHost, type Link } from '../mandos/enlace';
import { RemoteClient, RemotePlayer } from '../mandos/mando';
import { leads, reseat, type LobbyTeam, type Seat, type ToController, type ToHost } from '../mandos/protocolo';
import { MandoSala } from './MandoSala';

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

/** Lleva este mando a la partida en curso. Se hace antes de pintarla, para no enseñar la portada de paso. */
const goToGame = (client: RemoteClient) => {
  const game = client.current();
  if (game && game.phase !== 'finished') location.hash = `#/partida/${game.id}`;
  else if (location.hash.startsWith('#/mando/')) location.hash = '#/';
};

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
  // Los equipos que esperan en la sala. Con la partida en marcha no hay.
  const [lobby, setLobby] = useState<LobbyTeam[] | null>(null);
  // Los equipos sin móvil también los lleva este.
  const [free, setFree] = useState<number[]>([]);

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
        client.onLobby((teams) => {
          if (cancelled) return;
          if (!teams) goToGame(client);
          setLobby(teams);
        });
        client.onGameStarted(() => !cancelled && goToGame(client));
        setLobby(client.lobby);
        client.onFree((badges) => !cancelled && setFree(badges));
        setFree(client.free);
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

  // Al abrirse la sala o empezar la partida, el mando sigue con su equipo. Si lo han quitado, elige otra vez.
  useEffect(() => {
    if (status.kind !== 'connected' || !seat) return;
    const next = reseat(seat, lobby, status.client.current());
    if (next === seat) return;
    setSeat(next);
    remember(next ? { room, seat: next } : { room });
  }, [status, seat, lobby, room]);

  // Al conectar, la pantalla sabe qué sitio ocupa este mando, y el mando va a la partida en curso.
  useEffect(() => {
    if (status.kind !== 'connected' || !seat) return;
    const { client } = status;
    if (reseat(seat, client.lobby, client.current()) !== seat) return;
    client.sit(seat, '');
    if (!client.lobby) goToGame(client);
  }, [status, seat]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3_500);
    return () => clearTimeout(timer);
  }, [notice]);

  const choose = (next: Seat) => {
    fillPhone();
    if (client && !client.lobby) goToGame(client);
    setSeat(next);
    remember({ room, seat: next });
  };

  const change = () => {
    client?.stand();
    setSeat(null);
  };

  const place = useMemo(() => seat && { seat, free }, [seat, free]);

  const leave = (to: '/#/' | '/#/unirse' = '/#/') => {
    remember(null);
    location.replace(to);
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
          <button type="button" className="boton" onClick={() => leave('/#/unirse')}>Escanear otro código</button>
          <button type="button" className="boton-plano" onClick={() => leave()}>Usar este dispositivo solo</button>
        </div>
      </main>
    );
  }

  const teams: { id: string; name: string; badge: number; phones?: number }[] = lobby ?? client!.current()?.teams ?? [];
  if (!seat) {
    return (
      <main className="vacio mando-conexion">
        <Rayos />
        <h1>{lobby ? '¿Qué equipo sois?' : '¿Quién lleva este mando?'}</h1>
        <p className="nota">
          {lobby
            ? 'Cada móvil lleva su equipo. Si solo hay uno, los lleva todos.'
            : 'Cada móvil lleva su equipo y los que no tengan móvil. Toda la mesa puede tocarlo todo.'}
        </p>
        <ul className="mando-sitios" data-sala={!!lobby || undefined}>
          <li className="mando-mesa">
            <button type="button" className={lobby ? 'boton' : 'boton-principal'} onClick={() => choose({ kind: 'table' })}>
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
                {!!team.phones && <small>Ya tiene móvil</small>}
              </button>
            </li>
          ))}
        </ul>
        {!teams.length && <p className="nota">Cuando empiece la partida podréis elegir un equipo.</p>}
      </main>
    );
  }

  const label = seatLabel(seat, teams, free);
  const all = teams.every((team) => leads(seat, team.id, teams, free));

  return (
    <>
      <div className="mando-barra" role="status">
        <DeviceMobileIcon aria-hidden />
        <span>
          Mando de <b>{seat.kind === 'table' || (all && teams.length > 1) ? lowerFirst(label) : label}</b>
        </span>
        <button type="button" className="boton-plano" onClick={change}>Cambiar</button>
        <BotonPantalla className="boton-plano mando-completa" />
      </div>
      {notice && <p className="mando-aviso" role="alert">{notice}</p>}
      {status.kind === 'lost' && (
        <div className="aviso mando-perdido" role="alert">
          <p>Se ha perdido la conexión con la pantalla.</p>
          <button type="button" className="boton" onClick={connect}>Volver a conectar</button>
        </div>
      )}
      {lobby ? (
        <MandoSala teams={lobby} free={free} team={lobby.find((team) => seat.kind === 'team' && team.id === seat.teamId) ?? null} onRename={(name) => client!.rename(name)} />
      ) : (
        <SeatContext.Provider value={place}>
          <App client={client!} controller />
        </SeatContext.Provider>
      )}
    </>
  );
}
