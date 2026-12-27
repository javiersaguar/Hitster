import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { memoryMailbox, redisMailbox } from '../../servidor/buzon';
import { createSignalStore, signalFetch } from '../../servidor/senales';
import type { Command, GameView } from '../contrato/tipos';
import { addTeam, DEFAULT_TEAMS, nameProblem } from '../equipos';
import { cameraProblem, readLink } from './lector';
import { acceptAim, freeName, freeTeams, lobbyId, playerRefusal, refusal, rename, reseat, type LobbyTeam } from './protocolo';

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
    // Empezar la partida lo hace quien la prepara: si no, la revancha se quedaba sin repartir.
    expect(refusal(team('equipo-2'), { type: 'StartGame' }, game)).toBeNull();
    expect(refusal(team('equipo-2'), { type: 'UnlockClue' }, game)).toBe('Ahora decide el equipo en turno.');
    expect(refusal(team('equipo-2'), { type: 'PassChallenge', teamId: 'equipo-2' }, game)).toBeNull();
    expect(refusal(team('equipo-2'), { type: 'PassChallenge', teamId: 'equipo-1' }, game)).toBe('Ese botón es de otro equipo.');
  });

  it('el disco lo toca el equipo en turno; el volumen, cualquiera', () => {
    expect(playerRefusal(team('equipo-1'), { action: 'play' }, game)).toBeNull();
    expect(playerRefusal(team('equipo-2'), { action: 'play' }, game)).not.toBeNull();
    expect(playerRefusal(team('equipo-2'), { action: 'volume', volume: 0.3 }, game)).toBeNull();
  });
});

describe('los equipos sin móvil', () => {
  const teams = [{ id: 'equipo-1', badge: 0 }, { id: 'equipo-2', badge: 2 }, { id: 'equipo-3', badge: 5 }];
  const playing = { activeTeamId: 'equipo-2', teams } as GameView;
  const nobody = new Set<number>();

  it('los llevan los móviles que haya, sin quitarle el suyo a nadie', () => {
    expect(freeTeams(teams, [], nobody, playing)).toEqual([0, 2, 5]);
    expect(freeTeams(teams, [team('equipo-1')], nobody, playing)).toEqual([2, 5]);
    expect(freeTeams(teams, [team('equipo-1'), team(lobbyId(2))], nobody, playing)).toEqual([5]);
    expect(freeTeams(teams, [team('equipo-1')], new Set([2]), playing)).toEqual([5]);
    expect(freeTeams(teams, [{ kind: 'table' }, team('equipo-1')], nobody, playing)).toEqual([]);
  });

  it('un móvil solo empieza el turno, toca el disco y hace HITSTER por cualquiera', () => {
    const free = [2, 5];
    expect(refusal(team('equipo-1'), { type: 'StartTurn' }, playing, free)).toBeNull();
    expect(refusal(team('equipo-1'), { type: 'PassChallenge', teamId: 'equipo-3' }, playing, free)).toBeNull();
    expect(playerRefusal(team('equipo-1'), { action: 'play' }, playing, free)).toBeNull();
    expect(refusal(team('equipo-1'), { type: 'StartTurn' }, playing, [5])).not.toBeNull();
    expect(refusal(team('equipo-1'), { type: 'PassChallenge', teamId: 'equipo-2' }, playing, [5])).not.toBeNull();
  });
});

describe('la carta que se está colocando', () => {
  const round = { id: 'r1', teamId: 'equipo-1', placement: null, pendingRivals: [], result: null };
  const placing = { phase: 'placing', round, teams: [{ id: 'equipo-1', cards: [{ id: 'a' }, { id: 'b' }] }, { id: 'equipo-2', cards: [] }] } as unknown as GameView;
  const gap = { leftCardId: 'a', rightCardId: 'b' };
  const aim = { roundId: 'r1', teamId: 'equipo-1', placing: true, gap, held: true };

  it('la enseñan el equipo en turno y la mesa, no los demás', () => {
    expect(acceptAim(team('equipo-1'), aim, placing)).toEqual(aim);
    expect(acceptAim({ kind: 'table' }, aim, placing)).toEqual(aim);
    expect(acceptAim(team('equipo-2'), aim, placing)).toBeNull();
    expect(acceptAim(team('equipo-2'), { ...aim, teamId: 'equipo-2' }, placing)).toBeNull();
  });

  it('en el HITSTER la mueve el rival que aún no ha decidido', () => {
    const challenging = { ...placing, phase: 'challenging', round: { ...round, placement: { gap }, pendingRivals: ['equipo-2'], accepted: 'equipo-2' } } as unknown as GameView;
    const rival = { ...aim, teamId: 'equipo-2' };
    expect(acceptAim(team('equipo-2'), rival, challenging)).toEqual(rival);
    expect(acceptAim(team('equipo-1'), aim, challenging)).toBeNull();
  });

  it('lo de otra ronda se ignora y un hueco que no existe cuenta como ninguno', () => {
    expect(acceptAim(team('equipo-1'), { ...aim, roundId: 'r0' }, placing)).toBeNull();
    expect(acceptAim(team('equipo-1'), { ...aim, gap: { leftCardId: 'b', rightCardId: 'a' } }, placing)).toMatchObject({ gap: null, held: false });
    expect(acceptAim(team('equipo-1'), aim, null)).toBeNull();
  });
});

describe('el QR leído desde la app', () => {
  const origin = 'https://hitster-festival.vercel.app';
  const room = '4k2j9x0a7b3m5n8p1q6r';

  it('solo vale el de una sala de esta misma dirección', () => {
    expect(readLink(`${origin}/#/mando/${room}`, origin)).toEqual({ room });
    expect(readLink(`http://192.168.1.94:5273/#/mando/${room}`, origin)).toEqual({ problem: expect.stringContaining('192.168.1.94:5273') });
    for (const other of ['https://example.com/', room, `#/mando/${room}`, `${origin}/#/mando/NO`]) {
      expect(readLink(other, origin)).toEqual({ problem: expect.stringContaining('no es de HITSTER') });
    }
  });

  it('dice qué hacer si la cámara no se abre', () => {
    expect(cameraProblem(new DOMException('', 'NotAllowedError'))).toContain('permiso');
    expect(cameraProblem(new DOMException('', 'NotFoundError'))).toContain('no tiene cámara');
    expect(cameraProblem(new Error('x'))).toBe('No se ha podido abrir la cámara.');
  });
});

describe('el nombre de cada mando', () => {
  it('no repite el de otro que sigue conectado', () => {
    expect(freeName([])).toBe('Mando 1');
    expect(freeName(['Mando 1'])).toBe('Mando 2');
    expect(freeName(['Mando 2'])).toBe('Mando 1');
    expect(freeName(['iPad de Ana', 'Mando 1', 'Mando 2'])).toBe('Mando 3');
  });
});

describe('la sala antes de la partida', () => {
  const lobby = (badges: number[]): LobbyTeam[] => badges.map((badge) => ({ id: lobbyId(badge), name: `Equipo ${badge + 1}`, badge, phones: 0 }));
  const playing = { teams: [{ id: 'equipo-1', badge: 0 }, { id: 'equipo-2', badge: 2 }] } as GameView;

  it('al empezar, cada móvil sigue con el equipo de su dibujo aunque se quitara otro', () => {
    expect(reseat(team(lobbyId(2)), null, playing)).toEqual(team('equipo-2'));
    expect(reseat({ kind: 'table' }, null, playing)).toEqual({ kind: 'table' });
  });

  it('al abrir otra sala después de jugar, el móvil conserva su equipo', () => {
    expect(reseat(team('equipo-1'), lobby([0, 1]), playing)).toEqual(team(lobbyId(0)));
  });

  it('si quitan su equipo, el móvil vuelve a elegir', () => {
    expect(reseat(team(lobbyId(1)), lobby([0, 2]), null)).toBeNull();
    expect(reseat(team(lobbyId(1)), null, playing)).toBeNull();
  });

  it('un móvil solo cambia el nombre de su equipo, y sin repetirlo', () => {
    expect(rename(DEFAULT_TEAMS, team(lobbyId(1)), '  Los Martes ')).toEqual([DEFAULT_TEAMS[0], { name: 'Los Martes', badge: 1 }]);
    expect(rename(DEFAULT_TEAMS, team(lobbyId(1)), 'equipo 1')).toBe('Este nombre ya lo tiene otro equipo.');
    expect(rename(DEFAULT_TEAMS, team(lobbyId(1)), '   ')).toBe('Escribid un nombre.');
    expect(rename(DEFAULT_TEAMS, { kind: 'table' }, 'Los Martes')).toBe('Elegid antes un equipo.');
    expect(rename(null, team('equipo-1'), 'Los Martes')).toMatch(/ya ha empezado/);
  });

  it('un equipo nuevo entra con un dibujo libre y un nombre sin usar', () => {
    const teams = addTeam([{ name: 'Equipo 3', badge: 0 }, { name: 'Los Martes', badge: 2 }]);
    expect(teams.at(-1)).toEqual({ name: 'Equipo 4', badge: 1 });
    expect(teams.map((_, i) => nameProblem(teams, i))).toEqual([null, null, null]);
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
    expect(offers.json).toEqual([{ id: '1', peer, sdp: 'oferta' }]);
    expect((await call(store, 'GET', '/salaprueba1/offers?since=1')).json).toEqual([]);
    expect((await call(store, 'GET', `/salaprueba1/answers/${peer}`)).status).toBe(204);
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
    expect((await call(store, 'POST', '/salaprueba2/offers', { peer: 'a1b2c3d4e5f60718', sdp: 'o' })).status).toBe(404);
  });

  it('lleva mensajes en los dos sentidos cuando no hay canal directo', async () => {
    const store = createSignalStore();
    const peer = 'a1b2c3d4e5f60718';
    expect((await call(store, 'POST', `/salaprueba3/relay/${peer}`, { messages: [1] })).status).toBe(404);
    await call(store, 'PUT', '/salaprueba3');
    expect((await call(store, 'POST', `/salaprueba3/relay/${peer}`, { messages: [{ t: 'hola' }] })).status).toBe(204);
    expect((await call(store, 'GET', '/salaprueba3/offers')).json).toEqual([{ id: '1', peer, messages: [{ t: 'hola' }] }]);
    await call(store, 'PUT', `/salaprueba3/relay/${peer}`, { messages: ['a'] });
    await call(store, 'PUT', `/salaprueba3/relay/${peer}`, { messages: ['b'] });
    const first = (await call(store, 'GET', `/salaprueba3/relay/${peer}`)).json as { id: string; messages: string[] }[];
    expect(first.map((row) => row.messages)).toEqual([['a'], ['b']]);
    expect((await call(store, 'GET', `/salaprueba3/relay/${peer}?since=${first[0]!.id}`)).json).toEqual([first[1]]);
  });

  it('en Vercel entiende la ruta reescrita y avisa si falta la base de datos', async () => {
    const handle = signalFetch(memoryMailbox());
    const at = (path: string, init?: RequestInit) => handle(new Request(`https://ejemplo.test/api/signal?ruta=${path}`, init));
    expect((await at('salaprueba4', { method: 'PUT' })).status).toBe(204);
    expect((await at('salaprueba4/offers', { method: 'POST', body: '{"peer":"a1b2c3d4e5f60718","sdp":"o"}' })).status).toBe(204);
    expect(await (await at('salaprueba4/offers&since=')).json()).toEqual([{ id: '1', peer: 'a1b2c3d4e5f60718', sdp: 'o' }]);
    expect((await signalFetch(null)(new Request('https://ejemplo.test/api/signal?ruta=salaprueba4', { method: 'PUT' }))).status).toBe(503);
  });

  it('habla con Redis por streams y no crea salas al escribir en una que no existe', async () => {
    const sent: unknown[] = [];
    const replies = [[{ result: null }], [{ result: [['5-0', ['d', '']], ['6-0', ['d', 'hola']]] }]];
    const box = redisMailbox('https://redis.test/', 'clave', (async (_url: string, init: RequestInit) => {
      sent.push(...(JSON.parse(String(init.body)) as unknown[]));
      return Response.json(replies.shift());
    }) as unknown as typeof fetch);
    expect(await box.append('sala:x', 'hola', true)).toBe(false);
    expect(await box.read('sala:x', '4-0')).toEqual([{ id: '6-0', data: 'hola' }]);
    expect(sent).toEqual([
      ['XADD', 'sala:x', 'NOMKSTREAM', 'MAXLEN', '~', 400, '*', 'd', 'hola'],
      ['XRANGE', 'sala:x', '(4-0', '+', 'COUNT', 100],
    ]);
  });
});
