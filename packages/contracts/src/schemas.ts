import { z } from 'zod';
import { PACKS } from './packs.ts';
import {
  DEFAULT_STARTING_CARDS, DEFAULT_TARGET_CARDS, GENRES, MAX_CHALLENGE_SECONDS, MAX_CLIP_SECONDS, MAX_FAME, MAX_STARTING_CARDS, MAX_TARGET_CARDS, MAX_TURN_SECONDS,
  MIN_CHALLENGE_SECONDS, MIN_CLIP_SECONDS, MIN_FAME, MIN_STARTING_CARDS, MIN_TARGET_CARDS, MIN_TURN_SECONDS,
  type Command, type CommandEnvelope, type CreateGameInput,
} from './types.ts';

const id = z.string().min(1).max(128);
const mode = z.enum(['intro', 'iconic']);
const gap = z.strictObject({ leftCardId: id.nullable(), rightCardId: id.nullable() });
const answer = z.strictObject({ artist: z.string().trim().max(200), title: z.string().trim().max(200) });
const reason = z.string().trim().min(1).max(120);

export const createGameSchema = z.strictObject({
  teams: z.array(z.strictObject({ name: z.string().trim().min(1).max(60), badge: z.number().int().min(0).max(255), headStart: z.number().int().min(0).max(MAX_TARGET_CARDS).optional() })).min(2),
  mode,
  pack: z.enum(PACKS).optional(),
  years: z.strictObject({ from: z.number().int().min(1900).max(2100), to: z.number().int().min(1900).max(2100) })
    .refine((range) => range.from <= range.to, 'El primer año no puede ser posterior al último.')
    .optional(),
  clipSeconds: z.number().int().min(MIN_CLIP_SECONDS).max(MAX_CLIP_SECONDS).optional(),
  hintSeconds: z.number().int().min(MIN_CLIP_SECONDS).max(MAX_CLIP_SECONDS).optional(),
  turnSeconds: z.number().int().min(MIN_TURN_SECONDS).max(MAX_TURN_SECONDS).optional(),
  challengeSeconds: z.number().int().min(MIN_CHALLENGE_SECONDS).max(MAX_CHALLENGE_SECONDS).optional(),
  clues: z.boolean().optional(),
  genres: z.array(z.enum(GENRES)).min(1, 'Marcad al menos un género.').max(GENRES.length)
    .refine((list) => new Set(list).size === list.length, 'Hay un género repetido.')
    .optional(),
  fame: z.strictObject({ from: z.number().int().min(MIN_FAME).max(MAX_FAME), to: z.number().int().min(MIN_FAME).max(MAX_FAME) })
    .refine((range) => range.from <= range.to, 'El mínimo de conocidas no puede pasar del máximo.')
    .optional(),
  targetCards: z.number().int().min(MIN_TARGET_CARDS).max(MAX_TARGET_CARDS).optional(),
  startingCards: z.number().int().min(MIN_STARTING_CARDS).max(MAX_STARTING_CARDS).optional(),
  purchaseTiming: z.enum(['between_turns', 'during_song']).optional(),
}).refine(
  (input) => input.teams.every(({ headStart = 0 }) => (input.startingCards ?? DEFAULT_STARTING_CARDS) + headStart < (input.targetCards ?? DEFAULT_TARGET_CARDS)),
  'Las cartas de salida tienen que ser menos que las de ganar.',
) satisfies z.ZodType<CreateGameInput>;

const command = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('StartGame') }),
  z.strictObject({ type: z.literal('BuyCard'), teamId: id }),
  z.strictObject({ type: z.literal('StartTurn') }),
  z.strictObject({ type: z.literal('ReportPlayback'), clip: z.enum(['main', 'hint']), event: z.enum(['started', 'completed']), roundId: id.optional() }),
  z.strictObject({ type: z.literal('ReportHintFailure'), reason }),
  z.strictObject({ type: z.literal('ReplaceCard'), reason }),
  z.strictObject({ type: z.literal('UnlockHint') }),
  z.strictObject({ type: z.literal('UnlockClue') }),
  z.strictObject({ type: z.literal('SubmitPlacement'), gap, answer }),
  z.strictObject({ type: z.literal('Challenge'), teamId: id, gap }),
  z.strictObject({ type: z.literal('AcceptChallenge'), teamId: id }),
  z.strictObject({ type: z.literal('PassChallenge'), teamId: id, forfeit: z.literal(true).optional() }),
  z.strictObject({ type: z.literal('TimeOut'), roundId: id }),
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
