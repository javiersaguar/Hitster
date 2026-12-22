import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { MAX_FAME, MIN_FAME } from '../../packages/contracts/src/types.ts';

const text = z.string().trim().min(1).max(400);
const familyId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,127}$/);
const localFile = z.string().min(1).max(1_000);
export const entrySchema = z.strictObject({
  familyId,
  file: localFile,
  artist: text,
  title: text,
  year: z.number().int().min(1950).max(2026),
  artistAliases: z.array(text).max(30).optional(),
  titleAliases: z.array(text).max(30).optional(),
  source: text,
  releaseSource: text,
  /** Sin género la canción solo sale cuando la mesa deja todos los géneros. */
  genre: text.optional(),
  /** Lo conocida que es en España, de 0 a 10. Sin él solo sale cuando la mesa no acota el índice. */
  fame: z.number().int().min(MIN_FAME).max(MAX_FAME).optional(),
  language: text.optional(),
  artistCountry: z.string().regex(/^[A-Z]{2}$/).optional(),
  familyFriendly: z.boolean(),
  iconicStartMs: z.number().int().min(10_000),
  /** Inicio audible del corte inicial. Por defecto, 0:00. */
  introStartMs: z.number().int().min(0).optional(),
  /** Imagen de la funda (JPG, PNG o WebP) dentro de la biblioteca. */
  coverFile: localFile.optional(),
  validUntil: z.iso.datetime({ offset: true }).optional(),
});

export const manifestSchema = z.strictObject({ tracks: z.array(entrySchema).min(1).max(5_000) });
export type ManifestEntry = z.infer<typeof entrySchema>;
export const retirementSchema = familyId;

export const AUDIO_EXTENSIONS = ['.mp3', '.flac', '.wav'];
export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export async function resolveInput(root: string, file: string, extensions = AUDIO_EXTENSIONS): Promise<string> {
  if (isAbsolute(file) || !extensions.includes(extname(file).toLowerCase())) {
    throw new Error(`Se esperaba una ruta relativa a un archivo ${extensions.join(', ')}.`);
  }
  const actual = await realpath(resolve(root, file));
  const path = relative(root, actual);
  if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path) || !(await stat(actual)).isFile()) {
    throw new Error('El archivo debe estar dentro de la biblioteca local.');
  }
  return actual;
}
