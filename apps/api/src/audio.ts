import { open, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import type { FastifyReply } from 'fastify';

export const audioDirectory = () => resolve(process.env.HITSTER_AUDIO_DIR ?? '.runtime/audio');

function audioPath(directory: string, file: string): string {
  if (!/^[\w-]+\.(?:wav|mp3)$/i.test(file)) throw new Error('Nombre de clip inválido.');
  return resolve(directory, file);
}

/** Funda de una revisión del catálogo. El nombre no revela la canción. */
export const coverName = (revision: string) => `${revision}-cover.jpg`;
const coverFile = /^[a-f0-9]{64}-cover\.jpg$/;

export async function sendCover(reply: FastifyReply, directory: string, file: string) {
  if (!coverFile.test(file)) return reply.code(404).send();
  let handle;
  try {
    handle = await open(resolve(directory, file), 'r');
  } catch {
    return reply.code(404).send();
  }
  try {
    const { size } = await handle.stat();
    // Solo se pide al destapar la carta; el nombre cambia con cada revisión.
    return reply.type('image/jpeg').header('Content-Length', size)
      .header('Cache-Control', 'private, max-age=604800, immutable')
      .send(handle.createReadStream());
  } catch (error) {
    await handle.close();
    throw error;
  }
}

export async function audioExists(directory: string, file: string): Promise<boolean> {
  try {
    return (await stat(audioPath(directory, file))).isFile();
  } catch {
    return false;
  }
}

export function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || size < 1) return null;
  const [, from, to] = match;
  if (!from && !to) return null;
  if (!from) {
    const suffix = Number(to);
    return Number.isSafeInteger(suffix) && suffix > 0 ? { start: Math.max(0, size - suffix), end: size - 1 } : null;
  }
  const start = Number(from);
  const end = to ? Math.min(Number(to), size - 1) : size - 1;
  return Number.isSafeInteger(start) && start <= end && start < size ? { start, end } : null;
}

export async function sendAudio(reply: FastifyReply, directory: string, file: string, range?: string) {
  let handle;
  try {
    handle = await open(audioPath(directory, file), 'r');
  } catch {
    return reply.code(404).send();
  }
  try {
    const { size } = await handle.stat();
    reply.type(extname(file) === '.wav' ? 'audio/wav' : 'audio/mpeg');
    reply.header('Accept-Ranges', 'bytes').header('Cache-Control', 'private, no-store');
    if (!range) return reply.header('Content-Length', size).send(handle.createReadStream());
    const part = parseRange(range, size);
    if (!part) {
      await handle.close();
      return reply.code(416).header('Content-Range', `bytes */${size}`).send();
    }
    const { start, end } = part;
    return reply.code(206)
      .header('Content-Length', end - start + 1)
      .header('Content-Range', `bytes ${start}-${end}/${size}`)
      .send(handle.createReadStream({ start, end }));
  } catch (error) {
    await handle.close();
    throw error;
  }
}
