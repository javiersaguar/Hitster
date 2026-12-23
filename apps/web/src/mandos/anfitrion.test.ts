import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameClient } from '../contrato/cliente';
import type { GameView } from '../contrato/tipos';
import type { Link } from './enlace';
import type { Seat, ToController, ToHost } from './protocolo';

const room = vi.hoisted(() => ({ enter: (_link: unknown): void => undefined }));
vi.mock('./enlace', () => ({
  newRoom: () => 'salaprueba1',
  listen: (_room: string, onLink: (link: unknown) => void) => {
    room.enter = onLink;
    return { attend: () => undefined, close: () => undefined };
  },
}));
vi.mock('../audio/useReproductor', () => ({
  currentPlayer: () => ({ subscribe: () => () => undefined, getState: () => ({ status: 'idle' }) }),
  chooseClip: () => undefined,
}));

const { Host, SharedClient } = await import('./anfitrion');

const game = { id: 'p1', version: 1, teams: [{ id: 'equipo-1', badge: 0 }, { id: 'equipo-2', badge: 1 }] } as unknown as GameView;

/** Un móvil que entra en la sala, elige equipo y recuerda lo último que le han dicho que lleva. */
function phone(teamId: string) {
  let receive: (message: unknown) => void = () => undefined;
  let closed = () => undefined as void;
  const told = { free: [] as number[] };
  const link = {
    relayed: false,
    send: (message: ToController) => {
      if (message.t === 'welcome') told.free = message.free ?? [];
      if (message.t === 'free') told.free = message.badges;
    },
    onMessage: (listener: (message: unknown) => void) => void (receive = listener),
    onClose: (listener: () => void) => void (closed = listener),
    close: () => closed(),
  } as unknown as Link;
  room.enter(link);
  const say = (message: ToHost) => receive(message);
  const sit = (id: string) => say({ t: 'hello', seat: { kind: 'team', teamId: id } satisfies Seat, name: '' });
  sit(teamId);
  return { told, say, sit, leave: () => closed() };
}

async function table() {
  const client = new SharedClient({ getCurrentGame: async () => game } as unknown as GameClient);
  await client.getCurrentGame();
  const host = new Host(client);
  host.open();
  return host;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('el único móvil lleva también el otro equipo, hasta que entra el suyo', async () => {
  const host = await table();
  const first = phone('equipo-1');
  expect(first.told.free).toEqual([1]);
  const second = phone('equipo-2');
  expect([first.told.free, second.told.free, host.getState().free]).toEqual([[], [], []]);
  // Si cambia de equipo, el que deja queda libre al momento.
  second.say({ t: 'stand' });
  expect(first.told.free).toEqual([1]);
});

it('a un móvil que se bloquea se le guarda el equipo tres minutos', async () => {
  await table();
  const first = phone('equipo-1');
  phone('equipo-2').leave();
  expect(first.told.free).toEqual([]);
  vi.advanceTimersByTime(2 * 60_000);
  const back = phone('equipo-2');
  vi.advanceTimersByTime(10 * 60_000);
  expect(first.told.free).toEqual([]);
  back.leave();
  vi.advanceTimersByTime(3 * 60_000);
  expect(first.told.free).toEqual([1]);
});

it('en la sala no se guarda sitio a nadie', async () => {
  const host = await table();
  host.setLobby([{ name: 'Equipo 1', badge: 0 }, { name: 'Equipo 2', badge: 1 }]);
  const first = phone('sala-0');
  phone('sala-1').leave();
  expect(first.told.free).toEqual([1]);
});
