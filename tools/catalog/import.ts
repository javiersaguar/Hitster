import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { audioDirectory, coverName } from '../../apps/api/src/audio.ts';
import type { CatalogEntry } from '../../apps/api/src/catalog.ts';
import { makePool, migrate, transaction } from '../../apps/api/src/database.ts';
import { clipLength, durationMs, MIN_CLIP_MS, renderClip, renderCover } from './clips.ts';
import { IMAGE_EXTENSIONS, manifestSchema, resolveInput, retirementSchema, type ManifestEntry } from './manifest.ts';

interface Prepared {
  entry: ManifestEntry;
  input: string;
  cover?: string;
  /** Duración del archivo completo. */
  length: number;
  song: CatalogEntry;
}

/** Problemas por familia. Con --skip-invalid se informan y el resto del lote sigue. */
type Problems = string[];

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Ejecuta `task` sobre cada elemento con como mucho `limit` a la vez. */
async function eachLimit<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function inspect(library: string, tracks: ManifestEntry[], jobs: number, problems: Problems): Promise<Prepared[]> {
  const families = new Set<string>();
  const fingerprints = new Set<string>();
  const output: (Prepared | undefined)[] = [];

  const unique = tracks.filter((entry) => {
    if (!families.has(entry.familyId)) return families.add(entry.familyId);
    problems.push(`${entry.familyId}: Familia repetida en el lote.`);
    return false;
  });
  await eachLimit(unique.map((entry, index) => ({ entry, index })), jobs, async ({ entry, index }) => {
    try {
      if (entry.validUntil && Date.parse(entry.validUntil) <= Date.now()) throw new Error('El permiso indicado ha caducado.');
      const input = await resolveInput(library, entry.file);
      const cover = entry.coverFile ? await resolveInput(library, entry.coverFile, IMAGE_EXTENSIONS) : undefined;
      const length = await durationMs(input);
      if (entry.iconicStartMs + MIN_CLIP_MS > length) throw new Error('El corte icónico supera el final del archivo.');
      if ((entry.introStartMs ?? 0) + MIN_CLIP_MS > length) throw new Error('El corte inicial supera el final del archivo.');
      const sourceSha256 = await hashFile(input);
      const { file: _file, validUntil: _until, coverFile: _cover, ...metadata } = entry;
      const revision = createHash('sha256').update(JSON.stringify({ metadata, sourceSha256 })).digest('hex');
      output[index] = { entry, input, cover, length, song: { ...metadata, sourceSha256, id: revision } };
    } catch (error) {
      problems.push(`${entry.familyId}: ${message(error)}`);
    }
  });
  // El orden del manifiesto decide qué copia se queda si dos archivos son idénticos.
  return output.filter((item): item is Prepared => {
    if (!item) return false;
    if (!fingerprints.has(item.song.sourceSha256!)) return Boolean(fingerprints.add(item.song.sourceSha256!));
    problems.push(`${item.entry.familyId}: Archivo idéntico a otra canción del lote.`);
    return false;
  });
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then((info) => info.isFile(), () => false);
}

async function publish(prepared: Prepared[], jobs: number, problems: Problems, skipInvalid: boolean): Promise<Prepared[]> {
  const directory = audioDirectory();
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, '.import-'));
  const pool = makePool();
  try {
    await migrate(pool);
    // Una revisión ya publicada con sus cortes no se vuelve a renderizar.
    const { rows } = await pool.query<{ id: string; intro_file: string; iconic_file: string }>(
      'SELECT id, intro_file, iconic_file FROM catalog_songs WHERE id = ANY($1) AND current_revision AND revoked_at IS NULL',
      [prepared.map(({ song }) => song.id)],
    );
    const done = new Set<string>();
    for (const row of rows) {
      if (await exists(join(directory, row.intro_file)) && await exists(join(directory, row.iconic_file))) done.add(row.id);
    }
    const rendered: Prepared[] = [];
    await eachLimit(prepared.filter(({ song }) => !done.has(song.id)), jobs, async (item) => {
      const { song, input, entry, length, cover } = item;
      try {
        const intro = entry.introStartMs ?? 0;
        await renderClip(input, join(staging, `${song.id}-intro.mp3`), intro, clipLength(length, intro));
        await renderClip(input, join(staging, `${song.id}-iconic.mp3`), entry.iconicStartMs, clipLength(length, entry.iconicStartMs));
        if (cover) {
          await renderCover(cover, join(staging, coverName(song.id)));
          song.cover = `/covers/${coverName(song.id)}`;
        }
        rendered.push(item);
      } catch (error) {
        if (!skipInvalid) throw error;
        problems.push(`${entry.familyId}: ${message(error)}`);
      }
    });
    const published: Prepared[] = [];
    await transaction(pool, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(4549874)');
      for (const item of rendered) {
        const { song, entry } = item;
        const conflict = await db.query(`
          SELECT id FROM catalog_songs
          WHERE (metadata->>'sourceSha256' = $1 AND family_id <> $2)
             OR (id = $3 AND revoked_at IS NOT NULL)
        `, [song.sourceSha256, song.familyId, song.id]);
        if (conflict.rowCount) {
          const problem = `Grabación duplicada en otra familia o revisión retirada: ${song.familyId}`;
          if (!skipInvalid) throw new Error(problem);
          problems.push(`${song.familyId}: ${problem}`);
          continue;
        }
        const intro = `${song.id}-intro.mp3`;
        const iconic = `${song.id}-iconic.mp3`;
        const files = song.cover ? [intro, iconic, coverName(song.id)] : [intro, iconic];
        for (const file of files) await rename(join(staging, file), join(directory, file));
        await db.query('UPDATE catalog_songs SET current_revision = false WHERE family_id = $1', [song.familyId]);
        await db.query(`
          INSERT INTO catalog_songs (id, family_id, metadata, intro_file, iconic_file, valid_until)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (id) DO UPDATE SET current_revision = true, valid_until = EXCLUDED.valid_until
        `, [song.id, song.familyId, song, intro, iconic, entry.validUntil ?? null]);
        published.push(item);
      }
    });
    return [...prepared.filter(({ song }) => done.has(song.id)), ...published];
  } finally {
    await pool.end();
    await rm(staging, { recursive: true, force: true });
  }
}

async function retire(family: string): Promise<void> {
  const id = retirementSchema.parse(family);
  const pool = makePool();
  try {
    await migrate(pool);
    const changed = await transaction(pool, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(4549874)');
      return db.query(`
        UPDATE catalog_songs SET revoked_at = now(), current_revision = false
        WHERE family_id = $1 AND revoked_at IS NULL AND NOT is_demo
      `, [id]);
    });
    console.log(`${changed.rowCount} revisiones retiradas de ${id}.`);
  } finally {
    await pool.end();
  }
}

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    manifest: { type: 'string' },
    apply: { type: 'boolean' },
    retire: { type: 'string' },
    jobs: { type: 'string' },
    'skip-invalid': { type: 'boolean' },
  },
});
try {
  if (values.retire) {
    if (values.root || values.manifest || values.apply) throw new Error('Usa --retire por separado.');
    await retire(values.retire);
  } else {
    if (!values.root || !values.manifest) throw new Error('Indica --root CARPETA --manifest ARCHIVO [--apply] [--jobs N] [--skip-invalid].');
    const jobs = Number(values.jobs ?? 4);
    if (!Number.isInteger(jobs) || jobs < 1 || jobs > 32) throw new Error('--jobs debe ser un entero entre 1 y 32.');
    const skipInvalid = values['skip-invalid'] ?? false;
    const manifest = manifestSchema.parse(JSON.parse(await readFile(values.manifest, 'utf8')));
    const problems: Problems = [];
    let inspected = await inspect(await realpath(values.root), manifest.tracks, jobs, problems);
    if (problems.length && !skipInvalid) throw new Error(problems.join('\n'));
    if (values.apply) inspected = await publish(inspected, jobs, problems, skipInvalid);
    console.log(JSON.stringify({
      mode: values.apply ? 'aplicado' : 'simulación',
      tracks: inspected.map(({ song }) => ({ id: song.id, familyId: song.familyId, title: song.title, year: song.year })),
      count: inspected.length,
      skipped: problems,
    }, null, 2));
  }
} catch (error) {
  console.error(message(error));
  process.exitCode = 1;
}
