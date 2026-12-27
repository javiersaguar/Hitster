import { useContext, useEffect, useState, type ReactNode } from 'react';
import { ClientProvider } from './componentes/Cliente';
import { HostContext, useHost } from './componentes/Mandos';
import { usePantallaEncendida } from './componentes/usePantallaEncendida';
import type { GameClient } from './contrato/cliente';
import type { GameView } from './contrato/tipos';
import { Canciones } from './pantallas/Canciones';
import { Configuracion, type Setup } from './pantallas/Configuracion';
import { Inicio } from './pantallas/Inicio';
import { Partida } from './pantallas/Partida';
import { Tele } from './pantallas/Tele';
import { Unirse } from './pantallas/Unirse';

/** Rutas en el fragmento de la URL: recargar a mitad de turno vuelve a la partida. */
const routes = { home: '#/', setup: '#/nueva', tele: '#/tele', join: '#/unirse', songs: '#/canciones', game:(id: string) => `#/partida/${id}` };

function useHash(): string {
  const [hash, setHash] = useState(location.hash || routes.home);
  useEffect(() => {
    const update = () => setHash(location.hash || routes.home);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return hash;
}

const go = (hash: string) => {
  location.hash = hash;
};

interface Props {
  client: GameClient;
  tools?: ReactNode;
  offline?: boolean;
  controller?: boolean;
}

/** Vuelve a la portada con la app recién arrancada, que así elige otra vez el catálogo. */
const reload = () => {
  history.replaceState(null, '', routes.home);
  location.reload();
};

/**
 * `tools` son los controles del simulador. Con la API real no se pasan.
 * `offline` dice que se juega con el paquete de canciones del dispositivo.
 * `controller` es un móvil que maneja la partida de otra pantalla.
 */
export function App({ client, tools, offline = false, controller = false }: Props) {
  const hash = useHash();
  const [saved, setSaved] = useState<GameView | null>(null);
  const [previous, setPrevious] = useState<Setup | null>(null);
  const gameId = hash.match(/^#\/partida\/(.+)$/)?.[1];
  // Solo la pantalla que tiene la partida puede ser la tele. En un mando no hay.
  const host = useContext(HostContext);
  const { lobby } = useHost(host);
  usePantallaEncendida(((!!host || controller) && !!gameId) || !!lobby);

  // Con la partida en marcha se acaba la espera: los móviles de la sala pasan a jugar.
  useEffect(() => {
    if (gameId) host?.setLobby(null);
  }, [host, gameId]);

  // Con mandos: si empieza una partida en otro dispositivo, todos van a ella.
  useEffect(() => client.onGameStarted?.((id) => location.hash !== routes.game(id) && go(routes.game(id))), [client]);

  useEffect(() => {
    if (gameId) return;
    let alive = true;
    void client
      .getCurrentGame()
      .then((game) => alive && setSaved(game))
      .catch(() => alive && setSaved(null));
    return () => {
      alive = false;
    };
  }, [client, gameId, hash]);

  const rematch = (game: GameView) => {
    setPrevious({
      mode: game.mode,
      pack: game.config.pack ?? null,
      teams: game.teams.map(({ name, badge, headStart }) => ({ name, badge, headStart, members: previous?.teams.find((team) => team.badge === badge)?.members })),
      years: game.config.years ?? null,
      clipSeconds: game.config.clipSeconds ?? 10,
      hintSeconds: game.config.hintSeconds ?? 10,
      turnSeconds: game.config.turnSeconds ?? null,
      challengeSeconds: game.config.challengeSeconds ?? null,
      clues: game.config.clues ?? false,
      genres: game.config.genres ?? null,
      fame: game.config.fame ?? null,
      targetCards: game.config.targetCards,
      startingCards: game.config.startingCards,
      purchaseTiming: game.config.purchaseTiming,
    });
    go(routes.setup);
  };

  return (
    <ClientProvider value={client}>
      {gameId ? (
        <Partida key={gameId} gameId={gameId} tools={tools} onExit={() => go(routes.home)} onRematch={rematch} />
      ) : hash === routes.songs ? (
        // El cliente se elige al arrancar: tras cambiar el paquete, se recarga la app.
        <Canciones onBack={() => go(routes.home)} onChanged={reload} />
      ) : hash === routes.setup ? (
        <Configuracion
          previous={previous}
          replacesSavedGame={!!saved}
          onStart={(id, setup) => {
            setPrevious(setup);
            go(routes.game(id));
          }}
          backTo={lobby ? 'Móviles' : 'Inicio'}
          onBack={(setup) => {
            setPrevious(setup);
            go(lobby ? routes.tele : routes.home);
          }}
        />
      ) : hash === routes.join && !controller ? (
        <Unirse onBack={() => go(routes.home)} onRoom={(room) => go(`#/mando/${room}`)} />
      ) : hash === routes.tele && host ? (
        <Tele onBack={() => go(routes.home)} onReady={() => go(routes.setup)} />
      ) : (
        <Inicio
          saved={saved}
          onCreate={() => {
            setPrevious(null);
            go(routes.setup);
          }}
          onTele={host ? () => {
            setPrevious(null);
            go(routes.tele);
          } : undefined}
          onJoin={controller ? undefined : () => go(routes.join)}
          onResume={() => saved && go(routes.game(saved.id))}
          offline={offline}
          onSongs={controller ? undefined : () => go(routes.songs)}
        />
      )}
    </ClientProvider>
  );
}
