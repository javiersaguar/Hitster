import { z } from 'zod';
import type { Command, CommandEnvelope, CreateGameInput } from './types.ts';

const id = z.string().min(1).max(128);
const mode = z.enum(['intro', 'iconic']);
const gap = z.strictObject({ leftCardId: id.nullable(), rightCardId: id.nullable() });
const answer = z.strictObject({ artist: z.string().trim().max(200), title: z.string().trim().max(200) });
const reason = z.string().trim().min(1).max(120);

export const createGameSchema = z.strictObject({
  teams: z.array(z.strictObject({ name: z.string().trim().min(1).max(60), badge: z.number().int().min(0).max(255) })).min(2),
  mode,
}) satisfies z.ZodType<CreateGameInput>;

const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('StartGame') }),
  z.strictObject({ type: z.literal('BuyCard'), teamId: id }),
  z.strictObject({ type: z.literal('StartTurn') }),
  z.strictObject({ type: z.literal('ReportPlayback'), clip: z.enum(['main', 'hint']), event: z.enum(['started', 'completed']), roundId: id.optional() }),
  z.strictObject({ type: z.literal('ReportHintFailure'), reason }),
  z.strictObject({ type: z.literal('ReplaceCard'), reason }),
  z.strictObject({ type: z.literal('UnlockHint') }),
  z.strictObject({ type: z.literal('SubmitPlacement'), gap, answer }),
  z.strictObject({ type: z.literal('Challenge'), teamId: id, gap }),
  z.strictObject({ type: z.literal('PassChallenge'), teamId: id }),
  z.strictObject({ type: z.literal('Reveal') }),
  z.strictObject({ type: z.literal('Continue') }),
  z.strictObject({ type: z.literal('AwardSpokenAnswer') }),
]) satisfies z.ZodType<Command>;

export const commandEnvelopeSchema = z.strictObject({
  commandId: id,
  expectedVersion: z.number().int().nonnegative(),
  command,
}) satisfies z.ZodType<CommandEnvelope>;

export const reportAnswerSchema = z.strictObject({
  roundId: id,
  field: z.enum(['artist', 'title']),
});
