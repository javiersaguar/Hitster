import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createSignalStore } from '../../servidor/senales';
import type { Command, GameView } from '../contrato/tipos';
import { playerRefusal, refusal } from './protocolo';

const game = { activeTeamId: 'equipo-1' } as GameView;
const team = (teamId: string) => ({ kind: 'team', teamId }) as const;

describe('qué puede hacer cada mando', () => {
  it('toda la mesa lo decide todo menos los avisos del reproductor', () => {
    expect(refusal({ kind: 'table' }, { type: 'StartTurn' }, game)).toBeNull();
    expect(refusal({ kind: 'table' }, { type: 'BuyCard', teamId: 'equipo-2' }, game)).toBeNull();
    expect(refusal({ kind: 'table' }, { type: 'ReportPlayback', clip: 'main', event: 'started' } as Command, game)).not.toBeNull();
  });

  it('un equipo solo decide su turno y sus propios botones', () => {
    expect(refusal(team('equipo-1'), { type: 'StartTurn' }, game)).toBeNull();
    expect(refusal(team('equipo-2'), { type: 'StartTurn' }, game)).toBe('Ahora decide el equipo en turno.');
    expect(refusal(team('equipo-2'), { type: 'PassChallenge', teamId: 'equipo-2' }, game)).toBeNull();
    expect(refusal(team('equipo-2'), { type: 'PassChallenge', teamId: 'equipo-1' }, game)).toBe('Ese botón es de otro equipo.');
  });

  it('el disco lo toca el equipo en turno; el volumen, cualquiera', () => {
    expect(playerRefusal(team('equipo-1'), { action: 'play' }, game)).toBeNull();
    expect(playerRefusal(team('equipo-2'), { action: 'play' }, game)).not.toBeNull();
    expect(playerRefusal(team('equipo-2'), { action: 'volume', volume: 0.3 }, game)).toBeNull();
  });
});

/** Petición y respuesta mínimas para probar el middleware sin levantar un servidor. */
async function call(store: ReturnType<typeof createSignalStore>, method: string, url: string, body?: unknown) {
  const req = Object.assign(new EventEmitter(), { method, url, destroy: () => undefined }) as unknown as IncomingMessage;
  let status = 0;
  let text = '';
  const done = new Promise<void>((resolve) => {
    const res = {
      headersSent: false,
      set statusCode(value: number) {
        status = value;
      },
      setHeader: () => undefined,
      end: (chunk?: string) => {
        text = chunk ?? '';
        resolve();
      },
    } as unknown as ServerResponse;
    store.middleware(req, res, () => resolve());
  });
  if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)));
  req.emit('end');
  await done;
  return { status, json: text ? JSON.parse(text) : null };
}

describe('servidor de señales', () => {
  it('cruza la oferta del mando y la respuesta de la pantalla', async () => {
    const store = createSignalStore();
    const peer = 'a1b2c3d4e5f60718';
    expect((await call(store, 'POST', '/salaprueba1/offers', { peer, sdp: 'oferta' })).status).toBe(404);
    expect((await call(store, 'PUT', '/salaprueba1')).status).toBe(204);
    expect((await call(store, 'POST', '/salaprueba1/offers', { peer, sdp: 'oferta' })).status).toBe(204);
    const offers = await call(store, 'GET', '/salaprueba1/offers?since=0');
    expect(offers.json).toEqual([{ n: 1, peer, sdp: 'oferta' }]);
    expect((await call(store, 'GET', '/salaprueba1/offers?since=1')).json).toEqual([]);
    expect((await call(store, 'GET', `/salaprueba1/answers/${peer}`)).status).toBe(404);
    expect((await call(store, 'PUT', `/salaprueba1/answers/${peer}`, { sdp: 'respuesta' })).status).toBe(204);
    expect((await call(store, 'GET', `/salaprueba1/answers/${peer}`)).json).toEqual({ sdp: 'respuesta' });
  });

  it('rechaza salas y mandos con nombres raros y olvida las salas viejas', async () => {
    let now = 0;
    const store = createSignalStore(() => now);
    expect((await call(store, 'PUT', '/../etc')).status).toBe(400);
    await call(store, 'PUT', '/salaprueba2');
    expect((await call(store, 'POST', '/salaprueba2/offers', { peer: 'x', sdp: 'o' })).status).toBe(400);
    now = 3 * 60 * 60 * 1000;
    expect((await call(store, 'GET', '/salaprueba2/offers')).status).toBe(404);
  });
});
