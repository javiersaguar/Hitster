import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';

/**
 * Servidor de señales para conectar mandos: guarda en memoria la oferta de cada
 * mando y la respuesta del anfitrión hasta que se encuentran. No ve la partida
 * ni el audio, que van por el canal directo entre ellos. Lo monta el servidor de
 * la web (desarrollo y vista previa) en `/signal`.
 */
interface Offer {
  n: number;
  peer: string;
  sdp: string;
}

interface Room {
  offers: Offer[];
  answers: Map<string, string>;
  touched: number;
}

const ROOM = /^[a-z0-9]{8,40}$/;
const PEER = /^[a-f0-9]{16}$/;
const MAX_ROOMS = 32;
const MAX_OFFERS = 64;
const MAX_BODY = 32 * 1024;
const TTL_MS = 2 * 60 * 60 * 1000;

type Next = (error?: unknown) => void;

export function createSignalStore(now = () => Date.now()) {
  const rooms = new Map<string, Room>();
  let counter = 0;

  const sweep = () => {
    for (const [id, room] of rooms) if (now() - room.touched > TTL_MS) rooms.delete(id);
  };

  const reply = (res: ServerResponse, status: number, body?: unknown): void => {
    res.statusCode = status;
    res.setHeader('Cache-Control', 'no-store');
    if (body === undefined) {
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };

  const read = (req: IncomingMessage) =>
    new Promise<unknown>((done, fail) => {
      let size = 0;
      const parts: Buffer[] = [];
      req.on('data', (part: Buffer) => {
        size += part.length;
        if (size > MAX_BODY) {
          fail(new Error('too_large'));
          req.destroy();
        } else parts.push(part);
      });
      req.on('end', () => {
        try {
          done(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'));
        } catch {
          fail(new Error('bad_json'));
        }
      });
      req.on('error', fail);
    });

  /** Direcciones IPv4 de la red de casa: con ellas el QR lleva una URL que el móvil alcanza. */
  const addresses = () =>
    Object.values(networkInterfaces())
      .flat()
      .filter((item) => item && item.family === 'IPv4' && !item.internal)
      .map((item) => item!.address)
      // Primero las de una wifi de casa; las 172.x suelen ser de Docker o WSL y un móvil no llega.
      .sort((a, b) => rank(a) - rank(b));

  const rank = (address: string) => (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : 2);

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    sweep();
    const url = new URL(req.url ?? '/', 'http://local');
    const [roomId, kind, peer] = url.pathname.split('/').filter(Boolean);
    const method = req.method ?? 'GET';

    if (roomId === 'direcciones' && method === 'GET') return reply(res, 200, { addresses: addresses() });
    if (!roomId || !ROOM.test(roomId)) return reply(res, 400);
    const room = rooms.get(roomId);

    if (!kind) {
      if (method === 'PUT') {
        if (!room && rooms.size >= MAX_ROOMS) return reply(res, 503);
        rooms.set(roomId, room ?? { offers: [], answers: new Map(), touched: now() });
        return reply(res, 204);
      }
      if (method === 'DELETE') {
        rooms.delete(roomId);
        return reply(res, 204);
      }
      return reply(res, 405);
    }
    if (!room) return reply(res, 404);
    room.touched = now();

    if (kind === 'offers' && method === 'POST') {
      const body = (await read(req)) as Partial<Offer>;
      if (typeof body.peer !== 'string' || !PEER.test(body.peer) || typeof body.sdp !== 'string') return reply(res, 400);
      if (room.offers.length >= MAX_OFFERS) return reply(res, 429);
      room.offers.push({ n: ++counter, peer: body.peer, sdp: body.sdp });
      return reply(res, 204);
    }
    if (kind === 'offers' && method === 'GET') {
      const since = Number(url.searchParams.get('since') ?? 0);
      return reply(res, 200, room.offers.filter((offer) => offer.n > since));
    }
    if (kind === 'answers' && peer && PEER.test(peer)) {
      if (method === 'PUT') {
        const body = (await read(req)) as { sdp?: unknown };
        if (typeof body.sdp !== 'string') return reply(res, 400);
        room.answers.set(peer, body.sdp);
        return reply(res, 204);
      }
      if (method === 'GET') {
        const sdp = room.answers.get(peer);
        return sdp ? reply(res, 200, { sdp }) : reply(res, 404);
      }
    }
    return reply(res, 405);
  }

  return {
    rooms,
    middleware: (req: IncomingMessage, res: ServerResponse, next: Next) => {
      handle(req, res).catch((error: unknown) => {
        if (res.headersSent) return next(error);
        reply(res, error instanceof Error && error.message === 'too_large' ? 413 : 400);
      });
    },
  };
}
