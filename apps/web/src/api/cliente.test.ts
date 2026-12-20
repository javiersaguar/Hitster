import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandResult, GameView } from '../contrato/tipos';
import { HttpClient } from './cliente';

const game = { id: 'partida-1', version: 2, phase: 'between_turns' } as GameView;

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('HttpClient', () => {
  it('lee CommandResult también en 409 y 422', async () => {
    const conflict: CommandResult = {
      ok: false,
      error: { code: 'version_conflict', message: 'La partida cambió. Vuelve a confirmar la acción.' },
      game,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(409, conflict)),
    );
    const client = new HttpClient();
    await expect(client.send('partida-1', { commandId: 'a', expectedVersion: 1, command: { type: 'StartTurn' } })).resolves.toEqual(
      conflict,
    );
  });

  it('trata un 404 de partida como ausencia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(404, null)),
    );
    await expect(new HttpClient().getGame('partida-1')).resolves.toBeNull();
  });

  it('omite partidas en setup o terminadas al continuar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(200, { ...game, phase: 'setup' })),
    );
    await expect(new HttpClient().getCurrentGame()).resolves.toBeNull();
  });

  it('pide el audio en el mismo origen', async () => {
    await expect(new HttpClient().clipUrl('partida-1', 'turno-1-a')).resolves.toBe('/games/partida-1/audio/turno-1-a');
  });

  it('si ya hay partida abierta, abre otro grupo y vuelve a crear', async () => {
    const open: CommandResult = {
      ok: false,
      error: { code: 'not_allowed', message: 'Ya hay una partida abierta para este grupo.' },
      game,
    };
    const created: CommandResult = { ok: true, game: { ...game, id: 'partida-2', phase: 'setup', version: 1 } };
    const fetchMock = vi.fn(async (path: string) => {
      if (path === '/groups') return json(200, { ok: true });
      if (fetchMock.mock.calls.filter((call) => call[0] === '/games').length === 1) return json(422, open);
      return json(201, created);
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(new HttpClient().createGame({ mode: 'intro', teams: [{ name: 'A', badge: 0 }, { name: 'B', badge: 1 }] })).resolves.toEqual(
      created,
    );
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual(['/games', '/groups', '/games']);
  });
});
