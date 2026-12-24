import { randomUUID } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { commandEnvelopeSchema, createGameSchema, PACKS, reportAnswerSchema, type CommandResult } from '@hitster/contracts';
import { audioExists, sendAudio, sendCover } from './audio.ts';
import { currentClip } from './catalog.ts';
import { catalogInfo, createGame, getClip, isRevealed, getView, rejected, reportAnswer, sendCommand } from './games.ts';

const sessionCookie = 'hitster_group';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function groupOf(request: FastifyRequest): string | undefined {
  const id = request.cookies[sessionCookie];
  return id && uuid.test(id) ? id : undefined;
}

function status(result: CommandResult, success = 200): number {
  if (result.ok) return success;
  switch (result.error.code) {
    case 'not_found': return 404;
    case 'version_conflict': return 409;
    case 'invalid_setup': return 400;
    default: return 422;
  }
}

function respond(reply: FastifyReply, result: CommandResult, success?: number) {
  return reply.code(status(result, success)).send(result);
}

export async function buildServer(pool: Pool, directory: string, logger = false) {
  const app = Fastify({ logger, bodyLimit: 16_384, exposeHeadRoutes: false });
  await app.register(fastifyCookie);
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
  });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  app.get<{ Querystring: { pack?: string } }>('/catalog', async (request, reply) => {
    const pack = PACKS.find((id) => id === request.query.pack) ?? null;
    return reply.send(await catalogInfo(pool, pack));
  });

  app.post('/games', async (request, reply) => {
    const input = createGameSchema.safeParse(request.body);
    if (!input.success) return respond(reply, rejected('invalid_setup', 'Indica un modo válido y al menos dos equipos con nombre.'));
    const currentGroup = groupOf(request);
    const group = currentGroup ?? randomUUID();
    const result = await createGame(pool, group, input.data);
    if (result.ok && !currentGroup) {
      reply.setCookie(sessionCookie, group, {
        httpOnly: true, sameSite: 'strict', path: '/', maxAge: 60 * 60 * 24 * 365,
      });
    }
    return respond(reply, result, 201);
  });

  app.get('/games/current', async (request, reply) => {
    const group = groupOf(request);
    const game = group ? await getView(pool, group) : null;
    return game ? reply.send(game) : reply.type('application/json').send('null');
  });

  app.post('/groups', async (_request, reply) => {
    reply.setCookie(sessionCookie, randomUUID(), {
      httpOnly: true, sameSite: 'strict', path: '/', maxAge: 60 * 60 * 24 * 365,
    });
    return reply.send({ ok: true });
  });

  app.get<{ Params: { id: string } }>('/games/:id', async (request, reply) => {
    const group = groupOf(request);
    const game = group && uuid.test(request.params.id) ? await getView(pool, group, request.params.id) : null;
    return reply.code(game ? 200 : 404).send(game);
  });

  app.post<{ Params: { id: string } }>('/games/:id/commands', async (request, reply) => {
    const { id } = request.params;
    const group = groupOf(request);
    if (!group || !uuid.test(id)) return respond(reply, rejected('not_found', 'No se encontró la partida de este grupo.'));
    const envelope = commandEnvelopeSchema.safeParse(request.body);
    if (!envelope.success) {
      return respond(reply, rejected('not_allowed', 'La acción no tiene el formato esperado.', await getView(pool, group, id)));
    }
    return respond(reply, await sendCommand(pool, group, id, envelope.data, (file) => audioExists(directory, file)));
  });

  app.post<{ Params: { id: string } }>('/games/:id/answer-reports', async (request, reply) => {
    const { id } = request.params;
    const group = groupOf(request);
    if (!group || !uuid.test(id)) return respond(reply, rejected('not_found', 'No se encontró la partida de este grupo.'));
    const report = reportAnswerSchema.safeParse(request.body);
    if (!report.success) return respond(reply, rejected('not_allowed', 'El aviso no tiene el formato esperado.'));
    return respond(reply, await reportAnswer(pool, group, id, report.data));
  });

  app.get<{ Params: { id: string; ref: string } }>('/games/:id/audio/:ref', async (request, reply) => {
    const group = groupOf(request);
    const { id, ref } = request.params;
    if (!group || !uuid.test(id)) return reply.code(404).send();
    const clip = await getClip(pool, group, id, ref);
    const file = clip && await currentClip(pool, clip.songId, clip.kind);
    return file ? sendAudio(reply, directory, file, request.headers.range) : reply.code(404).send();
  });

  // Parte icónica de una carta ya revelada: suena en la solución y en la pantalla final.
  app.get<{ Params: { id: string; songId: string } }>('/games/:id/cards/:songId/audio', async (request, reply) => {
    const group = groupOf(request);
    const { id, songId } = request.params;
    if (!group || !uuid.test(id) || !await isRevealed(pool, group, id, songId)) return reply.code(404).send();
    const file = await currentClip(pool, songId, 'iconic');
    return file ? sendAudio(reply, directory, file, request.headers.range) : reply.code(404).send();
  });

  app.get<{ Params: { file: string } }>('/covers/:file', async (request, reply) =>
    sendCover(reply, directory, request.params.file));

  return app;
}
