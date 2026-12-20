import type { Command } from '@hitster/contracts';
import { expect, it } from 'vitest';
import { summarize } from './summary.ts';

const at = (seconds: number, command: Command) => ({ at: new Date(seconds * 1000), command });

it('resume turnos completos, fichas y fallos de audio', () => {
  const summary = summarize({ teams: [] }, [
    at(0, { type: 'BuyCard', teamId: 'a' }),
    at(10, { type: 'StartTurn' }),
    at(30, { type: 'UnlockHint' }),
    at(50, { type: 'AwardSpokenAnswer' }),
    at(51, { type: 'AwardSpokenAnswer' }),
    at(70, { type: 'Continue' }),
    at(80, { type: 'StartTurn' }),
    at(90, { type: 'ReplaceCard', reason: 'audio' }),
    at(100, { type: 'Challenge', teamId: 'b', gap: { leftCardId: null, rightCardId: null } }),
    at(180, { type: 'Continue' }),
    at(200, { type: 'StartTurn' }),
  ]);
  expect(summary).toMatchObject({
    turns: 3, medianTurn: 80, longestTurn: 100, purchases: 1, challenges: 1, hints: 1, spokenAnswers: 1, audioFailures: 1,
  });
});

it('sin turnos completos no inventa una duración', () => {
  expect(summarize({ teams: [] }, [at(0, { type: 'StartTurn' })])).toMatchObject({ turns: 1, medianTurn: null, longestTurn: null });
});
