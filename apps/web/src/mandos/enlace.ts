/**
 * Enlace directo entre el anfitrión y un mando con un canal de datos WebRTC.
 * Por él solo viajan órdenes y estado; el audio nunca sale del anfitrión. Para
 * encontrarse se intercambian una oferta y una respuesta por el servidor de
 * señales (`/signal`), que no ve nada de la partida.
 */
export interface Link {
  send: (message: unknown) => void;
  onMessage: (listener: (message: unknown) => void) => void;
  onClose: (listener: () => void) => void;
  close: () => void;
}

/** Sin servidores STUN: anfitrión y mandos están en la misma wifi o en el punto de acceso del iPad. */
const CONFIG: RTCConfiguration = { iceServers: [] };
const GATHER_MS = 2_500;
const CONNECT_MS = 20_000;
const POLL_MS = 800;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Sala: el código que va en el QR. Basta con que no se pueda adivinar. */
export function newRoom(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

const newPeer = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Espera a tener todos los candidatos: la oferta viaja de una vez, sin goteo. */
async function gathered(pc: RTCPeerConnection): Promise<string> {
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>((done) => {
      const timer = setTimeout(done, GATHER_MS);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          done();
        }
      });
    });
  }
  return pc.localDescription!.sdp;
}

function wrap(pc: RTCPeerConnection, channel: RTCDataChannel): Link {
  const messages = new Set<(message: unknown) => void>();
  const closes = new Set<() => void>();
  let closed = false;
  const end = () => {
    if (closed) return;
    closed = true;
    for (const listener of closes) listener();
    pc.close();
  };
  // Lo que llega antes de que alguien escuche (el saludo de la pantalla) se guarda.
  let early: unknown[] | null = [];
  channel.addEventListener('message', (event) => {
    let message: unknown;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (early) early.push(message);
    else for (const listener of messages) listener(message);
  });
  channel.addEventListener('close', end);
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') end();
  });
  return {
    send: (message) => {
      if (channel.readyState === 'open') channel.send(JSON.stringify(message));
    },
    onMessage: (listener) => {
      messages.add(listener);
      if (!early) return;
      const queued = early;
      early = null;
      for (const message of queued) for (const each of messages) each(message);
    },
    onClose: (listener) => void closes.add(listener),
    close: end,
  };
}

const opened = (channel: RTCDataChannel) =>
  new Promise<void>((done, fail) => {
    if (channel.readyState === 'open') return done();
    const timer = setTimeout(() => fail(new Error('No se ha podido conectar con la pantalla.')), CONNECT_MS);
    channel.addEventListener('open', () => {
      clearTimeout(timer);
      done();
    });
  });

async function signal(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`/signal/${path}`, { ...init, headers: { 'Content-Type': 'application/json' } });
}

/** Mando: ofrece la conexión y espera a que el anfitrión responda. */
export async function connectToHost(room: string): Promise<Link> {
  const pc = new RTCPeerConnection(CONFIG);
  const channel = pc.createDataChannel('hitster', { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  const peer = newPeer();
  const sdp = await gathered(pc);
  const posted = await signal(`${room}/offers`, { method: 'POST', body: JSON.stringify({ peer, sdp }) });
  if (!posted.ok) throw new Error(posted.status === 404 ? 'Esa sala ya no existe. Escanead el código otra vez.' : 'No se ha podido avisar a la pantalla.');
  const deadline = Date.now() + CONNECT_MS;
  while (Date.now() < deadline) {
    const response = await signal(`${room}/answers/${peer}`);
    if (response.ok) {
      const { sdp: answer } = (await response.json()) as { sdp: string };
      await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      await opened(channel);
      return wrap(pc, channel);
    }
    await pause(POLL_MS);
  }
  pc.close();
  throw new Error('La pantalla no ha contestado. ¿Está abierta la ventana de mandos?');
}

/** Anfitrión: abre la sala y acepta a cada mando que llega. Devuelve cómo cerrarla. */
export function listen(room: string, onLink: (link: Link) => void, onError: (message: string) => void): () => void {
  let alive = true;
  let since = 0;
  void (async () => {
    const created = await signal(room, { method: 'PUT', body: '{}' }).catch(() => null);
    if (!created?.ok) return onError('Este servidor no deja conectar mandos.');
    while (alive) {
      try {
        const response = await signal(`${room}/offers?since=${since}`);
        if (response.ok) {
          const offers = (await response.json()) as { n: number; peer: string; sdp: string }[];
          for (const offer of offers) {
            since = Math.max(since, offer.n);
            void accept(room, offer.peer, offer.sdp).then(onLink, () => undefined);
          }
        }
      } catch {
        // Un corte breve del servidor no cierra la sala: se vuelve a preguntar.
      }
      await pause(POLL_MS);
    }
  })();
  return () => {
    alive = false;
    void signal(room, { method: 'DELETE' }).catch(() => undefined);
  };
}

async function accept(room: string, peer: string, offer: string): Promise<Link> {
  const pc = new RTCPeerConnection(CONFIG);
  const channel = new Promise<RTCDataChannel>((done) => pc.addEventListener('datachannel', (event) => done(event.channel)));
  await pc.setRemoteDescription({ type: 'offer', sdp: offer });
  await pc.setLocalDescription(await pc.createAnswer());
  const sdp = await gathered(pc);
  await signal(`${room}/answers/${peer}`, { method: 'PUT', body: JSON.stringify({ sdp }) });
  const open = await channel;
  await opened(open);
  return wrap(pc, open);
}
