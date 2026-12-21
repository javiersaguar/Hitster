import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { audioDirectory } from '../../apps/api/src/audio.ts';
import type { CatalogEntry } from '../../apps/api/src/catalog.ts';
import { makePool, migrate, transaction } from '../../apps/api/src/database.ts';
import { clipLength, durationMs, MIN_CLIP_MS, renderClip } from './clips.ts';
import { manifestSchema, resolveInput, retirementSchema, type ManifestEntry } from './manifest.ts';

interface Prepared {
  entry: ManifestEntry;
  input: string;
  /** Duración del archivo completo. */
  length: number;
  song: CatalogEntry;
}

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function inspect(library: string, tracks: ManifestEntry[]): Promise<Prepared[]> {
  const families = new Set<string>();
  const fingerprints = new Set<string>();
  const output: Prepared[] = [];
  const problems: string[] = [];

  for (const entry of tracks) {
    try {
      if (families.has(entry.familyId)) throw new Error('Familia repetida en el lote.');
      families.add(entry.familyId);
      if (entry.validUntil && Date.parse(entry.validUntil) <= Date.now()) throw new Error('El permiso indicado ha caducado.');
      const input = await resolveInput(library, entry.file);
      const length = await durationMs(input);
      if (entry.iconicStartMs + MIN_CLIP_MS > length) throw new Error('El corte icónico supera el final del archivo.');
      const sourceSha256 = await hashFile(input);
      if (fingerprints.has(sourceSha256)) throw new Error('Archivo idéntico a otra canción del lote.');
      fingerprints.add(sourceSha256);
      const { file: _file, validUntil: _until, ...metadata } = entry;
      const revision = createHash('sha256').update(JSON.stringify({ metadata, sourceSha256 })).digest('hex');
      output.push({ entry, input, length, song: { ...metadata, sourceSha256, id: revision } });
    } catch (error) {
      problems.push(`${entry.familyId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length) throw new Error(problems.join('\n'));
  return output;
}

async function publish(prepared: Prepared[]): Promise<void> {
  const directory = audioDirectory();
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, '.import-'));
  const pool = makePool();
  try {
    await migrate(pool);
    for (const { song, input, entry, length } of prepared) {
      await renderClip(input, join(staging, `${song.id}-intro.mp3`), 0, clipLength(length, 0));
      await renderClip(input, join(staging, `${song.id}-iconic.mp3`), entry.iconicStartMs, clipLength(length, entry.iconicStartMs));
    }
    await transaction(pool, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(4549874)');
      for (const { song, entry } of prepared) {
        const conflict = await db.query(`
          SELECT id FROM catalog_songs
          WHERE (metadata->>'sourceSha256' = $1 AND family_id <> $2)
             OR (id = $3 AND revoked_at IS NOT NULL)
        `, [song.sourceSha256, song.familyId, song.id]);
        if (conflict.rowCount) throw new Error(`Grabación duplicada en otra familia o revisión retirada: ${song.familyId}`);
        const intro = `${song.id}-intro.mp3`;
        const iconic = `${song.id}-iconic.mp3`;
        for (const file of [intro, iconic]) await rename(join(staging, file), join(directory, file));
        await db.query('UPDATE catalog_songs SET current_revision = false WHERE family_id = $1', [song.familyId]);
        await db.query(`
          INSERT INTO catalog_songs (id, family_id, metadata, intro_file, iconic_file, valid_until)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (id) DO UPDATE SET current_revision = true, valid_until = EXCLUDED.valid_until
        `, [song.id, song.familyId, song, intro, iconic, entry.validUntil ?? null]);
      }
    });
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
  options: { root: { type: 'string' }, manifest: { type: 'string' }, apply: { type: 'boolean' }, retire: { type: 'string' } },
});
try {
  if (values.retire) {
    if (values.root || values.manifest || values.apply) throw new Error('Usa --retire por separado.');
    await retire(values.retire);
  } else {
    if (!values.root || !values.manifest) throw new Error('Indica --root CARPETA --manifest ARCHIVO [--apply].');
    const manifest = manifestSchema.parse(JSON.parse(await readFile(values.manifest, 'utf8')));
    const inspected = await inspect(await realpath(values.root), manifest.tracks);
    if (values.apply) await publish(inspected);
    console.log(JSON.stringify({
      mode: values.apply ? 'aplicado' : 'simulación',
      tracks: inspected.map(({ song }) => ({ familyId: song.familyId, title: song.title, year: song.year })),
      count: inspected.length,
    }, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
