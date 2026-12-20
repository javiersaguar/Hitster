import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource/bungee/latin.css';
import '@fontsource/shrikhand/latin.css';
import { HttpClient } from './api/cliente';
import { App } from './App';
import { SimulatedClient } from './simulador/cliente';
import { PanelSimulador } from './simulador/PanelSimulador';
import './estilos/base.css';
import './estilos/mesa.css';
import './estilos/pantallas.css';
import './estilos/portada.css';

const api = import.meta.env.VITE_HITSTER_API === '1';
const client = api ? new HttpClient() : new SimulatedClient();
if (!api) {
  // Las pruebas de navegador leen de aquí la solución para acertar o fallar a propósito.
  Object.assign(window, { microsurcoSim: client });
}

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App client={client} tools={api ? undefined : <PanelSimulador client={client as SimulatedClient} />} />
  </StrictMode>,
);
