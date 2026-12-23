import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { createSignalStore } from './servidor/senales';

const api = 'http://127.0.0.1:5174';
const proxy = {
  '/games': { target: api, changeOrigin: true },
  '/groups': { target: api, changeOrigin: true },
  '/catalog': { target: api, changeOrigin: true },
  '/covers': { target: api, changeOrigin: true },
};

const publicFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? publicFiles(join(dir, entry.name)) : [join(dir, entry.name)]);

/**
 * Genera `sw.js` con la lista exacta de archivos de la compilación. El service
 * worker guarda la aplicación para abrirla sin red y sirve el paquete de
 * canciones desde la caché del dispositivo.
 */
function offlineShell(): Plugin {
  let root = '';
  return {
    name: 'hitster-sin-conexion',
    apply: 'build',
    configResolved(config) {
      root = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const statics = publicFiles(root).map((file) => `/${relative(root, file).split(sep).join('/')}`);
      const files = ['/', ...Object.keys(bundle).map((file) => `/${file}`), ...statics]
        .filter((file) => !file.endsWith('.map'));
      const version = Object.keys(bundle).filter((file) => file.startsWith('assets/')).sort().join('|');
      const template = readFileSync(new URL('./src/paquete/sw.template.js', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__FILES__', JSON.stringify(files))
          .replace('__VERSION__', JSON.stringify(simpleHash(version))),
      });
    },
  };
}

/** `/signal`: donde anfitrión y mandos se encuentran. Una sola memoria por servidor. */
function controllerSignals(): Plugin {
  const store = createSignalStore();
  return {
    name: 'hitster-senales',
    configureServer(server) {
      server.middlewares.use('/signal', store.middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/signal', store.middleware);
    },
  };
}

function simpleHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

export default defineConfig({
  plugins: [react(), offlineShell(), controllerSignals()],
  // Puerto propio para poder levantar a la vez la API del otro worktree.
  server: { port: 5273, strictPort: true, proxy },
  preview: { port: 5274, strictPort: true, proxy },
  // Se carga al abrir la cámara: si Vite lo descubriera entonces, recargaría la página.
  optimizeDeps: { include: ['jsqr'] },
  test: { include: ['src/**/*.test.ts'] },
});
