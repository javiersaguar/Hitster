/**
 * Enlace entre la pantalla y un mando. Se intenta un canal directo WebRTC, que no
 * sale de la red de casa; para encontrarse usan el servidor de señales (`/signal`).
 * Hay wifis que no dejan que dos dispositivos se vean: entonces los mensajes pasan
 * por ese mismo servidor, algo más lentos. El audio nunca sale de la pantalla.
 */
export interface Link {
  send: (message: unknown) => void;
  onMessage: (listener: (message: unknown) => void) => void;
  onClose: (listener: () => void) => void;
  close: () => void;
  /** Va por el servidor en vez de directo. */
  relayed: boolean;
}

/** Sin servidores STUN: anfitrión y mandos están en la misma wifi o en el punto de acceso del iPad. */
const CONFIG: RTCConfiguration = { iceServers: [] };
const GATHER_MS = 2_500;
const ANSWER_MS = 20_000;
const DIRECT_MS = 7_000;
/** Ritmo de consulta: con prisa mientras pasa algo y tranquilo el resto, para no gastar de más. */
const FAST_MS = 700;
const CALM_MS = 1_500;
const IDLE_MS = 5_000;
const BUSY_FOR_MS = 20_000;
const PING_MS = 30_000;
const SILENT_MS = 100_000;
/** Un mando con la pantalla apagada más de esto vuelve a entrar desde cero. */
const ASLEEP_MS = 60_000;
const RENEW_MS = 15 * 60_000;
/** Al volver a mirar el móvil, lo que se espera a que la pantalla conteste por el canal directo. */
const PONG_MS = 4_000;
/** En lugar de una oferta WebRTC: este mando pide hablar por el servidor. */
const RELAY = 'relay';

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const NO_ANSWER = 'La pantalla no ha contestado. ¿Sigue abierto el juego en ella?';
const NO_ROOM = 'Esa sala ya no existe. Escanead el código otra vez.';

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

/** Lo común a los dos caminos: quién escucha, qué llegó antes de tiempo y cerrar una sola vez. */
function endpoint(relayed: boolean, send: (message: unknown) => void, onEnd: () => void) {
  const messages = new Set<(message: unknown) => void>();
  const closes = new Set<() => void>();
  let closed = false;
  // Lo que llega antes de que alguien escuche (el saludo de la pantalla) se guarda.
  let early: unknown[] | null = [];
  const close = () => {
    if (closed) return;
    closed = true;
    onEnd();
    for (const listener of closes) listener();
  };
  const link: Link = {
    relayed,
    send: (message) => {
      if (!closed) send(message);
    },
    onMessage: (listener) => {
      messages.add(listener);
      if (!early) return;
      const queued = early;
      early = null;
      for (const message of queued) for (const each of messages) each(message);
    },
    onClose: (listener) => void closes.add(listener),
    close,
  };
  return {
    link,
    receive: (message: unknown) => {
      if (closed) return;
      if (early) early.push(message);
      else for (const listener of messages) listener(message);
    },
    isClosed: () => closed,
  };
}

function wrap(pc: RTCPeerConnection, channel: RTCDataChannel): Link {
  let heard = 0;
  const push = (message: unknown) => {
    if (channel.readyState === 'open') channel.send(JSON.stringify(message));
  };
  // Un móvil recién desbloqueado puede tener el canal muerto sin saberlo: se comprueba.
  const onVisible = () => {
    if (document.hidden) return;
    const asked = Date.now();
    push({ t: 'ping' });
    setTimeout(() => heard < asked && !document.hidden && link.close(), PONG_MS);
  };
  document.addEventListener('visibilitychange', onVisible);
  const { link, receive } = endpoint(false, push, () => {
    document.removeEventListener('visibilitychange', onVisible);
    pc.close();
  });
  channel.addEventListener('message', (event) => {
    heard = Date.now();
    let message: unknown;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return; // Un mensaje ilegible se ignora.
    }
    if (kindOf(message) === 'ping') push({ t: 'pong' });
    else if (kindOf(message) !== 'pong') receive(message);
  });
  channel.addEventListener('close', link.close);
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') link.close();
  });
  return link;
}

const opened = (channel: RTCDataChannel, ms: number) =>
  new Promise<boolean>((done) => {
    if (channel.readyState === 'open') return done(true);
    const timer = setTimeout(() => done(false), ms);
    channel.addEventListener('open', () => {
      clearTimeout(timer);
      done(true);
    });
  });

async function signal(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`/signal/${path}`, { ...init, headers: { 'Content-Type': 'application/json' } });
}

const kindOf = (message: unknown) => (message as { t?: string }).t;

/**
 * Cola de salida por el servidor: junta lo de un instante en un solo envío y, del
 * estado de la partida, del disco y de la carta que se coloca, manda solo lo último.
 */
function outbox(post: (messages: unknown[]) => Promise<Response>, onFail: () => void) {
  let queue: unknown[] = [];
  let sending = false;
  const flush = async () => {
    if (sending) return;
    sending = true;
    await pause(100);
    while (queue.length) {
      const batch = queue;
      queue = [];
      let sent = false;
      for (let attempt = 0; attempt < 4 && !sent; attempt += 1) {
        if (attempt) await pause(500 * attempt);
        const response = await post(batch).catch(() => null);
        if (response?.status === 404) break;
        sent = !!response?.ok;
      }
      if (!sent) {
        queue = [];
        sending = false;
        return onFail();
      }
    }
    sending = false;
  };
  return (message: unknown) => {
    const kind = kindOf(message);
    if (kind === 'game' || kind === 'player' || kind === 'lobby' || kind === 'aim') {
      const isState = typeof (message as { intent?: unknown }).intent === 'undefined';
      if (isState) queue = queue.filter((queued) => kindOf(queued) !== kind);
    }
    queue.push(message);
    void flush();
  };
}

/** Esta red ya ha demostrado que no deja el canal directo: al reconectar no se pierde tiempo en él. */
let isolated = false;

/** Mando: pide sitio en la sala. Prueba el canal directo y, si no se abre, va por el servidor. */
export async function connectToHost(room: string): Promise<Link> {
  if (!isolated && typeof RTCPeerConnection === 'function') {
    const direct = await connectDirect(room);
    if (direct) return direct;
  }
  const link = await connectRelayed(room);
  isolated = true;
  return link;
}

async function ask(room: string, peer: string, sdp: string): Promise<void> {
  const posted = await signal(`${room}/offers`, { method: 'POST', body: JSON.stringify({ peer, sdp }) });
  if (!posted.ok) throw new Error(posted.status === 404 ? NO_ROOM : 'No se ha podido avisar a la pantalla.');
}

async function connectDirect(room: string): Promise<Link | null> {
  const pc = new RTCPeerConnection(CONFIG);
  let link: Link | null = null;
  try {
    const channel = pc.createDataChannel('hitster', { ordered: true });
    await pc.setLocalDescription(await pc.createOffer());
    const peer = newPeer();
    await ask(room, peer, await gathered(pc));
    const deadline = Date.now() + ANSWER_MS;
    while (Date.now() < deadline) {
      const response = await signal(`${room}/answers/${peer}`);
      if (response.status === 200) {
        const { sdp: answer } = (await response.json()) as { sdp: string };
        await pc.setRemoteDescription({ type: 'answer', sdp: answer });
        if (await opened(channel, DIRECT_MS)) link = wrap(pc, channel);
        return link;
      }
      await pause(FAST_MS);
    }
    throw new Error(NO_ANSWER);
  } finally {
    if (!link) pc.close();
  }
}

async function connectRelayed(room: string): Promise<Link> {
  const peer = newPeer();
  await ask(room, peer, RELAY);
  let since = '';
  let busyUntil = Date.now() + BUSY_FOR_MS;
  let hiddenAt = document.hidden ? Date.now() : 0;
  let wake = () => undefined as void;

  const push = outbox(
    (messages) => signal(`${room}/relay/${peer}`, { method: 'POST', body: JSON.stringify({ messages }) }),
    () => end.link.close(),
  );
  const onVisible = () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (hiddenAt && Date.now() - hiddenAt > ASLEEP_MS) end.link.close();
    hiddenAt = 0;
    wake();
  };
  // Se despide para que la pantalla no siga contando con él.
  const bye = () =>
    void signal(`${room}/relay/${peer}`, { method: 'POST', body: JSON.stringify({ messages: [{ t: 'bye' }] }), keepalive: true }).catch(() => undefined);
  const onLeave = () => end.link.close();
  window.addEventListener('pagehide', onLeave);
  const ping = setInterval(() => !document.hidden && push({ t: 'ping' }), PING_MS);
  const end = endpoint(
    true,
    (message) => {
      busyUntil = Date.now() + BUSY_FOR_MS;
      push(message);
      wake();
    },
    () => {
      clearInterval(ping);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onLeave);
      bye();
      wake();
    },
  );
  document.addEventListener('visibilitychange', onVisible);

  let greeted = () => undefined as void;
  const hello = new Promise<void>((done) => (greeted = done));
  void (async () => {
    while (!end.isClosed()) {
      if (!document.hidden) {
        const rows = await signal(`${room}/relay/${peer}?since=${since}`)
          .then((response) => (response.ok ? (response.json() as Promise<{ id: string; messages: unknown[] }[]>) : []))
          .catch(() => []);
        for (const row of rows) {
          since = row.id;
          for (const message of row.messages) end.receive(message);
        }
        if (rows.length) {
          busyUntil = Date.now() + BUSY_FOR_MS;
          greeted();
        }
      }
      await Promise.race([pause(Date.now() < busyUntil ? FAST_MS : CALM_MS), new Promise<void>((done) => (wake = done))]);
    }
  })();

  const answered = await Promise.race([hello.then(() => true), pause(ANSWER_MS).then(() => false)]);
  if (!answered) {
    end.link.close();
    throw new Error(NO_ANSWER);
  }
  return end.link;
}

export interface Listener {
  close: () => void;
  /** Con la ventana de mandos abierta se atiende enseguida; si no, con calma. */
  attend: (attentive: boolean) => void;
}

interface Relayed {
  link: Link;
  receive: (message: unknown) => void;
  isClosed: () => boolean;
  seen: number;
}

/** Anfitrión: abre la sala y acepta a cada mando que llega. */
export function listen(room: string, onLink: (link: Link) => void, onError: (message: string) => void): Listener {
  let alive = true;
  let attentive = true;
  let since = '';
  let busyUntil = 0;
  let wake = () => undefined as void;
  const relayed = new Map<string, Relayed>();
  const open = () => signal(room, { method: 'PUT', body: '{}' }).catch(() => null);

  const relay = (peer: string) => {
    if (relayed.has(peer)) return;
    const push = outbox(
      (messages) => signal(`${room}/relay/${peer}`, { method: 'PUT', body: JSON.stringify({ messages }) }),
      () => end.link.close(),
    );
    const end = endpoint(true, push, () => void relayed.delete(peer));
    relayed.set(peer, { ...end, seen: Date.now() });
    onLink(end.link);
  };

  void (async () => {
    const created = await open();
    if (!created?.ok) return onError('Este servidor no deja conectar mandos.');
    let renewed = Date.now();
    while (alive) {
      if (Date.now() - renewed > RENEW_MS && (await open())?.ok) renewed = Date.now();
      try {
        const response = await signal(`${room}/offers?since=${since}`);
        if (response.ok) {
          const rows = (await response.json()) as { id: string; peer: string; sdp?: string; messages?: unknown[] }[];
          for (const row of rows) {
            since = row.id;
            if (row.sdp === RELAY) relay(row.peer);
            else if (row.sdp) void accept(room, row.peer, row.sdp).then((link) => link && onLink(link), () => undefined);
            const from = relayed.get(row.peer);
            if (!from) continue;
            from.seen = Date.now();
            for (const message of row.messages ?? []) {
              if (kindOf(message) === 'ping') continue;
              if (kindOf(message) === 'bye') {
                from.link.close();
                break;
              }
              busyUntil = Date.now() + BUSY_FOR_MS;
              from.receive(message);
            }
          }
          for (const from of [...relayed.values()]) if (Date.now() - from.seen > SILENT_MS) from.link.close();
        }
      } catch {
        // Un corte breve del servidor no cierra la sala: se vuelve a preguntar.
      }
      const wait = attentive || Date.now() < busyUntil ? FAST_MS : relayed.size ? CALM_MS : IDLE_MS;
      await Promise.race([pause(wait), new Promise<void>((done) => (wake = done))]);
    }
  })();

  return {
    close: () => {
      alive = false;
      wake();
      void signal(room, { method: 'DELETE' }).catch(() => undefined);
    },
    attend: (next) => {
      attentive = next;
      if (next) wake();
    },
  };
}

async function accept(room: string, peer: string, offer: string): Promise<Link | null> {
  const pc = new RTCPeerConnection(CONFIG);
  const channel = new Promise<RTCDataChannel | null>((done) => {
    pc.addEventListener('datachannel', (event) => done(event.channel));
    setTimeout(() => done(null), ANSWER_MS);
  });
  await pc.setRemoteDescription({ type: 'offer', sdp: offer });
  await pc.setLocalDescription(await pc.createAnswer());
  const sdp = await gathered(pc);
  await signal(`${room}/answers/${peer}`, { method: 'PUT', body: JSON.stringify({ sdp }) });
  const open = await channel;
  if (open && (await opened(open, DIRECT_MS))) return wrap(pc, open);
  // El mando lo intentará por el servidor.
  pc.close();
  return null;
}
