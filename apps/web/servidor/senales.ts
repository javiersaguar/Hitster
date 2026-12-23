import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { memoryMailbox, type Mailbox } from './buzon.js';

/**
 * Servidor de señales para conectar mandos. Guarda la oferta de cada mando y la
 * respuesta de la pantalla hasta que se encuentran y abren un canal directo.
 *
 *   PUT    /sala                      la pantalla abre la sala (o alarga su vida)
 *   DELETE /sala                      la cierra
 *   POST   /sala/offers               un mando pide sitio: { peer, sdp }
 *   GET    /sala/offers?since=        la pantalla recoge peticiones y mensajes de reserva
 *   PUT    /sala/answers/mando        la pantalla contesta: { sdp }
 *   GET    /sala/answers/mando        el mando recoge la respuesta
 *
 * Si la red no deja abrir el canal directo, los mensajes de la partida pasan por
 * aquí (nunca el audio). El código de la sala, que solo está en el QR, es la llave:
 *
 *   POST   /sala/relay/mando          del mando a la pantalla: { messages }
 *   PUT    /sala/relay/mando          de la pantalla al mando: { messages }
 *   GET    /sala/relay/mando?since=   el mando recoge los suyos: [{ id, messages }]
 */
const ROOM = /^[a-z0-9]{8,40}$/;
const PEER = /^[a-f0-9]{16}$/;
const SINCE = /^\d{1,20}(-\d{1,20})?$/;
const MAX_BODY = 128 * 1024;

export interface SignalRequest {
  method: string;
  /** Sin el prefijo `/signal`: `/sala/offers`. */
  path: string;
  since: string;
  body: () => Promise<string>;
}

export interface SignalReply {
  status: number;
  body?: unknown;
}

const roomKey = (room: string) => `sala:${room}`;
const answerKey = (room: string, peer: string) => `sala:${room}:respuesta:${peer}`;
const peerKey = (room: string, peer: string) => `sala:${room}:mando:${peer}`;

export function createSignals(mailbox: Mailbox) {
  return async ({ method, path, since, body }: SignalRequest): Promise<SignalReply> => {
    const [room, kind, peer] = path.split('/').filter(Boolean);
    if (!room || !ROOM.test(room) || (since && !SINCE.test(since))) return { status: 400 };

    const read = async (): Promise<Record<string, unknown> | null> => {
      try {
        const value: unknown = JSON.parse((await body()) || '{}');
        return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
      } catch (error) {
        if (error instanceof Error && error.message === 'too_large') throw error;
        return null;
      }
    };

    if (!kind) {
      if (method === 'PUT') await mailbox.open(roomKey(room));
      else if (method === 'DELETE') await mailbox.drop(roomKey(room));
      else return { status: 405 };
      return { status: 204 };
    }

    if (kind === 'offers') {
      if (method === 'GET') {
        const rows = await mailbox.read(roomKey(room), since);
        return { status: 200, body: rows.map((row) => ({ id: row.id, ...(JSON.parse(row.data) as object) })) };
      }
      if (method !== 'POST') return { status: 405 };
      const offer = await read();
      if (typeof offer?.peer !== 'string' || !PEER.test(offer.peer) || typeof offer.sdp !== 'string') return { status: 400 };
      const kept = await mailbox.append(roomKey(room), JSON.stringify({ peer: offer.peer, sdp: offer.sdp }), true);
      return { status: kept ? 204 : 404 };
    }

    if (!peer || !PEER.test(peer)) return { status: 400 };

    if (kind === 'answers') {
      if (method === 'GET') {
        const sdp = await mailbox.get(answerKey(room, peer));
        // 204: todavía no hay respuesta. No es un error, y así no ensucia la consola.
        return sdp ? { status: 200, body: { sdp } } : { status: 204 };
      }
      if (method !== 'PUT') return { status: 405 };
      const answer = await read();
      if (typeof answer?.sdp !== 'string') return { status: 400 };
      await mailbox.put(answerKey(room, peer), answer.sdp);
      return { status: 204 };
    }

    if (kind === 'relay') {
      if (method === 'GET') {
        const rows = await mailbox.read(peerKey(room, peer), since);
        return { status: 200, body: rows.map((row) => ({ id: row.id, messages: JSON.parse(row.data) as unknown })) };
      }
      if (method !== 'POST' && method !== 'PUT') return { status: 405 };
      const batch = await read();
      if (!Array.isArray(batch?.messages)) return { status: 400 };
      if (method === 'PUT') {
        await mailbox.append(peerKey(room, peer), JSON.stringify(batch.messages), false);
        return { status: 204 };
      }
      const kept = await mailbox.append(roomKey(room), JSON.stringify({ peer, messages: batch.messages }), true);
      return { status: kept ? 204 : 404 };
    }
    return { status: 404 };
  };
}

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

/** Para Vercel: recibe y devuelve los objetos estándar de la web. */
export function signalFetch(mailbox: Mailbox | null) {
  const handle = mailbox && createSignals(mailbox);
  return async (request: Request): Promise<Response> => {
    if (!handle) return new Response(null, { status: 503, headers });
    const url = new URL(request.url);
    try {
      const { status, body } = await handle({
        method: request.method,
        path: url.searchParams.get('ruta') ?? url.pathname.replace(/^\/(?:api\/)?signal/, ''),
        since: url.searchParams.get('since') ?? '',
        body: async () => {
          const text = await request.text();
          if (text.length > MAX_BODY) throw new Error('too_large');
          return text;
        },
      });
      return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
    } catch (error) {
      if (error instanceof Error && error.message === 'too_large') return new Response(null, { status: 413, headers });
      console.error('señales', error instanceof Error ? error.message : error);
      return new Response(null, { status: 502, headers });
    }
  };
}

/** Direcciones IPv4 de la red de casa: con ellas el QR lleva una URL que el móvil alcanza. */
const addresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((item) => item && item.family === 'IPv4' && !item.internal)
    .map((item) => item!.address)
    // Primero las de una wifi de casa; las 172.x suelen ser de Docker o WSL y un móvil no llega.
    .sort((a, b) => rank(a) - rank(b));

const rank = (address: string) => (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : 2);

const readNode = (req: IncomingMessage) =>
  new Promise<string>((done, fail) => {
    let size = 0;
    const parts: Buffer[] = [];
    req.on('data', (part: Buffer) => {
      size += part.length;
      if (size > MAX_BODY) {
        fail(new Error('too_large'));
        req.destroy();
      } else parts.push(part);
    });
    req.on('end', () => done(Buffer.concat(parts).toString('utf8')));
    req.on('error', fail);
  });

type Next = (error?: unknown) => void;

/** Para el servidor de la web en casa (desarrollo y vista previa): todo en memoria. */
export function createSignalStore(now = () => Date.now()) {
  const handle = createSignals(memoryMailbox(now));
  return {
    middleware: (req: IncomingMessage, res: ServerResponse, next: Next) => {
      const url = new URL(req.url ?? '/', 'http://local');
      const answer = ({ status, body }: SignalReply) => {
        res.statusCode = status;
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        res.end(body === undefined ? undefined : JSON.stringify(body));
      };
      if (url.pathname === '/direcciones' && req.method === 'GET') return answer({ status: 200, body: { addresses: addresses() } });
      handle({ method: req.method ?? 'GET', path: url.pathname, since: url.searchParams.get('since') ?? '', body: () => readNode(req) })
        .then(answer)
        .catch((error: unknown) => {
          if (res.headersSent) return next(error);
          const reason = error instanceof Error ? error.message : '';
          answer({ status: reason === 'too_large' ? 413 : reason === 'full' ? 503 : 400 });
        });
    },
  };
}
