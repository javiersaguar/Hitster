import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coverName, parseRange, sendCover } from './audio.ts';

describe('rangos del reproductor', () => {
  it.each([
    ['bytes=0-43', { start: 0, end: 43 }],
    ['bytes=95-', { start: 95, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=95-200', { start: 95, end: 99 }],
    ['bytes=100-', null],
    ['bytes=20-10', null],
    ['bytes=-0', null],
    ['bytes=0-1,4-5', null],
  ])('interpreta %s', (header, expected) => {
    expect(parseRange(header, 100)).toEqual(expected);
  });
});

describe('fundas del catálogo', () => {
  const revision = 'a'.repeat(64);
  let directory: string;
  const app = Fastify();
  app.get<{ Params: { file: string } }>('/covers/:file', (request, reply) =>
    sendCover(reply, directory, request.params.file));

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'fundas-'));
    await writeFile(join(directory, coverName(revision)), 'jpg');
    await writeFile(join(directory, 'secreto.mp3'), 'mp3');
  });
  afterAll(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  it('sirve la funda de una revisión como imagen', async () => {
    const response = await app.inject(`/covers/${coverName(revision)}`);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.body).toBe('jpg');
  });

  it.each(['secreto.mp3', `${'b'.repeat(64)}-cover.jpg`, '..%2Fsecreto.mp3'])('no sirve %s', async (file) => {
    expect((await app.inject(`/covers/${file}`)).statusCode).toBe(404);
  });
});
