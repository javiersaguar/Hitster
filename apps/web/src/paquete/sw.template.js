/* Service worker de HITSTER. Lo genera vite.config.ts al compilar. */
const VERSION = __VERSION__;
const FILES = __FILES__;
const SHELL = `hitster-app-${VERSION}`;
const PACK = 'hitster-paquete-v1';
/** Rutas de la API del anfitrión: siempre a la red. */
const API = ['/games', '/groups', '/catalog', '/covers', '/signal'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('hitster-app-') && name !== SHELL) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (API.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`))) return;

  if (url.pathname.startsWith('/paquete/')) {
    event.respondWith(caches.open(PACK)
      .then((cache) => cache.match(url.pathname, { ignoreVary: true }))
      .then((hit) => hit ?? new Response('', { status: 404 })));
    return;
  }

  if (request.mode === 'navigate') {
    // Con red, la versión nueva; sin ella, la guardada.
    event.respondWith(fetch(request).catch(() => caches.match('/', { cacheName: SHELL, ignoreVary: true }).then((hit) => hit ?? Response.error())));
    return;
  }

  event.respondWith(caches.match(request, { cacheName: SHELL, ignoreVary: true }).then((hit) => hit ?? fetch(request)));
});
