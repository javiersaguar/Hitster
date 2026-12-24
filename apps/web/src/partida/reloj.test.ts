import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Aim } from '../contrato/cliente';
import type { Command, GameView } from '../contrato/tipos';
import { Clock, leftOf } from './reloj';

const gap = { leftCardId: 'a', rightCardId: null };
const placing = (extra: object = {}) => ({
  id: 'p1', phase: 'placing', config: { turnSeconds: 30 },
  round: { id: 'r1', teamId: 'e1', pendingRivals: [], result: null }, ...extra,
}) as unknown as GameView;
const challenging = () => placing({ phase: 'challenging', round: { id: 'r1', teamId: 'e1', pendingRivals: ['e2'], result: null } });
const aim = (extra: Partial<Aim> = {}): Aim => ({ roundId: 'r1', teamId: 'e1', placing: true, gap: null, held: false, ...extra });

function table(game: GameView) {
  const now = { game, aim: null as Aim | null, sounding: false, reject: [] as string[] };
  const sent: Command[] = [];
  const clock = new Clock({
    game: () => now.game, aim: () => now.aim, sounding: () => now.sounding,
    send: async (command) => {
      sent.push(command);
      return !now.reject.includes(command.type);
    },
  });
  const stop = clock.start('p1');
  return { now, sent, clock, stop, left: () => Math.round(leftOf(clock.getState()!) / 1_000) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('contador de la mesa', () => {
  it('a cero sin carta puesta pierde el turno; con carta puesta la confirma', async () => {
    const empty = table(placing());
    await vi.advanceTimersByTimeAsync(29_900);
    expect(empty.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(150);
    expect(empty.sent).toEqual([{ type: 'TimeOut', roundId: 'r1' }]);
    empty.stop();
    const placed = table(placing());
    placed.now.aim = aim({ gap });
    await vi.advanceTimersByTimeAsync(30_050);
    expect(placed.sent[0]).toMatchObject({ type: 'SubmitPlacement', gap });
    placed.stop();
  });

  it('se para mientras suena la canción y sigue donde estaba', async () => {
    const t = table(placing());
    await vi.advanceTimersByTimeAsync(10_000);
    t.now.sounding = true;
    t.clock.update();
    await vi.advanceTimersByTimeAsync(60_000);
    expect([t.left(), t.sent]).toEqual([20, []]);
    t.now.sounding = false;
    t.clock.update();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(t.left()).toBe(15);
  });

  it('en el HITSTER cuenta desde que se acepta, y echarse atrás no regala tiempo', async () => {
    const t = table(challenging());
    expect(t.clock.getState()).toBeNull();
    t.now.aim = aim({ teamId: 'e2' });
    t.clock.update();
    await vi.advanceTimersByTimeAsync(12_000);
    t.now.aim = aim({ teamId: 'e2', placing: false });
    t.clock.update();
    expect(t.clock.getState()).toBeNull();
    t.now.aim = aim({ teamId: 'e2' });
    t.clock.update();
    expect(t.left()).toBe(18);
    await vi.advanceTimersByTimeAsync(18_050);
    expect(t.sent).toEqual([{ type: 'PassChallenge', teamId: 'e2' }]);
  });

  it('un HITSTER en un hueco que ya no vale cuenta como un no', async () => {
    const t = table(challenging());
    t.now.reject = ['Challenge'];
    t.now.aim = aim({ teamId: 'e2', gap });
    t.clock.update();
    await vi.advanceTimersByTimeAsync(30_050);
    expect(t.sent.slice(0, 2)).toEqual([{ type: 'Challenge', teamId: 'e2', gap }, { type: 'PassChallenge', teamId: 'e2' }]);
  });

  it('sin contador, o sin la partida en pantalla, no cuenta', () => {
    const t = table(placing({ config: { turnSeconds: null } }));
    expect(t.clock.getState()).toBeNull();
    const seen = table(placing());
    seen.stop();
    expect(seen.clock.getState()).toBeNull();
  });
});
