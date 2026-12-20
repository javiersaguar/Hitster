import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { z } from 'zod';

const text = z.string().trim().min(1).max(400);
const familyId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,127}$/);
export const entrySchema = z.strictObject({
  familyId,
  file: z.string().min(1).max(1_000),
  artist: text,
  title: text,
  year: z.number().int().min(1950).max(2026),
  artistAliases: z.array(text).max(30).optional(),
  titleAliases: z.array(text).max(30).optional(),
  source: text,
  releaseSource: text,
  genre: text,
  language: text,
  artistCountry: z.string().regex(/^[A-Z]{2}$/).optional(),
  familyFriendly: z.boolean(),
  iconicStartMs: z.number().int().min(10_000),
  validUntil: z.iso.datetime({ offset: true }).optional(),
});

export const manifestSchema = z.strictObject({ tracks: z.array(entrySchema).min(1).max(5_000) });
export type ManifestEntry = z.infer<typeof entrySchema>;
export const retirementSchema = familyId;

export async function resolveInput(root: string, file: string): Promise<string> {
  if (isAbsolute(file) || !['.mp3', '.flac', '.wav'].includes(extname(file).toLowerCase())) {
    throw new Error('Se esperaba una ruta relativa a un archivo MP3, FLAC o WAV.');
  }
  const actual = await realpath(resolve(root, file));
  const path = relative(root, actual);
  if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path) || !(await stat(actual)).isFile()) {
    throw new Error('El archivo debe estar dentro de la biblioteca local.');
  }
  return actual;
}
