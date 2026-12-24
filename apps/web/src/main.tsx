import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource/bungee/latin.css';
import '@fontsource/shrikhand/latin.css';
import { HttpClient } from './api/cliente';
import { App } from './App';
import type { GameClient } from './contrato/cliente';
import { HostContext } from './componentes/Mandos';
import { music } from './audio/musica';
import { Host, SharedClient } from './mandos/anfitrion';
import { CONTROLLER_KEY, Mando, savedController } from './pantallas/Mando';
import { installedPack, PACK_KEYS, packAudio, packSongs } from './paquete/almacen';
import { setCatalog } from './simulador/catalogo';
import { SimulatedClient } from './simulador/cliente';
import { PanelSimulador } from './simulador/PanelSimulador';
import './estilos/base.css';
import './estilos/paquetes.css';
import './estilos/mesa.css';
import './estilos/pantallas.css';
import './estilos/portada.css';
import './estilos/espectaculo.css';
import './estilos/movil.css';
import './estilos/final.css';

const api = import.meta.env.VITE_HITSTER_API === '1';

/**
 * Tres maneras de jugar, por orden: con un paquete de canciones guardado en el
 * dispositivo (sin conexión), con la API del ordenador de casa o con la demo.
 */
async function chooseClient(): Promise<{ client: GameClient; offline: boolean }> {
  const pack = await installedPack();
  if (pack) {
    setCatalog(packSongs(pack));
    return { client: new SimulatedClient(PACK_KEYS, packAudio(pack)), offline: true };
  }
  return { client: api ? new HttpClient() : new SimulatedClient(), offline: false };
}

// La app instalada se abre sin red. En desarrollo no se registra para no servir código viejo.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

const root = createRoot(document.getElementById('raiz')!);
// Un móvil que escanea el QR de la pantalla se convierte en mando de esa partida.
const scanned = () => location.hash.match(/^#\/mando\/([a-z0-9]{8,40})$/)?.[1];
const room = scanned() ?? savedController()?.room;
// Con el juego ya abierto llega un código nuevo, del lector o de la cámara: se arranca otra vez como mando.
window.addEventListener('hashchange', () => scanned() && location.reload());

if (room) {
  sessionStorage.setItem(CONTROLLER_KEY, JSON.stringify({ ...savedController(), room }));
  root.render(
    <StrictMode>
      <Mando room={room} />
    </StrictMode>,
  );
} else {
  const { client, offline } = await chooseClient();
  const simulated = !api && !offline;
  if (simulated) {
    // Las pruebas de navegador leen de aquí la solución para acertar o fallar a propósito.
    Object.assign(window, { microsurcoSim: client });
  }
  // Esta pantalla es el anfitrión: tiene la partida y el sonido, y acepta mandos.
  const shared = new SharedClient(client);
  music.prepare();
  root.render(
    <StrictMode>
      <HostContext.Provider value={new Host(shared)}>
        <App
          client={shared}
          offline={offline}
          tools={simulated ? <PanelSimulador client={client as SimulatedClient} /> : undefined}
        />
      </HostContext.Provider>
    </StrictMode>,
  );
}
