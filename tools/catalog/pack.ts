/**
 * Genera el paquete sin conexión: un .tar con catalogo.json, los cortes y las
 * fundas del catálogo elegible. Se copia al iPad (AirDrop o cable) y la web lo
 * importa desde «Canciones sin conexión». El audio va tal cual lo sirve la API.
 *
 *   tsx tools/catalog/pack.ts --out /mnt/d/Hitster/paquete/hitster.tar [--limit 50]
 */
import { createReadStream, createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, rename, stat } from 'node:fs/promises';
import { once } from 'node:events';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { audioDirectory } from '../../apps/api/src/audio.ts';
import { loadCatalog } from '../../apps/api/src/catalog.ts';
import { makePool } from '../../apps/api/src/database.ts';
import { padding, tarEnd, tarHeader } from './tar.ts';

export interface PackSong {
  id: string;
  title: string;
  artist: string;
  year: number;
  genre?: string;
  fame?: number;
  titleAliases?: string[];
  artistAliases?: string[];
  intro: string;
  iconic: string;
  cover?: string;
}

interface PackFile {
  name: string;
  path: string;
  size: number;
}

async function write(out: WriteStream, chunk: Buffer): Promise<void> {
  if (!out.write(chunk)) await once(out, 'drain');
}

async function copy(out: WriteStream, path: string): Promise<number> {
  let copied = 0;
  for await (const chunk of createReadStream(path)) {
    copied += (chunk as Buffer).length;
    await write(out, chunk as Buffer);
  }
  return copied;
}

const exists = (path: string) => stat(path).then((info) => info.size, () => null);

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { out: { type: 'string' }, limit: { type: 'string' }, audio: { type: 'string' } },
  });
  if (!values.out) throw new Error('Falta --out con la ruta del .tar.');
  const directory = values.audio ?? audioDirectory();
  const limit = values.limit ? Number(values.limit) : Infinity;

  const pool = makePool();
  let catalog: Awaited<ReturnType<typeof loadCatalog>>;
  try {
    catalog = await loadCatalog(pool);
  } finally {
    await pool.end();
  }

  const songs: PackSong[] = [];
  const files: PackFile[] = [];
  const families = new Set<string>();
  let missing = 0;
  for (const song of catalog.eligible) {
    if (songs.length >= limit) break;
    if (families.has(song.familyId)) continue;
    const row = catalog.rows.get(song.id)!;
    const intro = join(directory, row.intro_file);
    const iconic = join(directory, row.iconic_file);
    const coverFile = song.cover ? basename(song.cover) : null;
    const cover = coverFile ? join(directory, coverFile) : null;
    const [introSize, iconicSize, coverSize] = await Promise.all([exists(intro), exists(iconic), cover ? exists(cover) : null]);
    if (introSize === null || iconicSize === null) {
      missing += 1;
      continue;
    }
    families.add(song.familyId);
    const entry: PackSong = {
      id: song.id,
      title: song.title,
      artist: song.artist,
      year: song.year,
      ...(song.genre ? { genre: song.genre } : {}),
      ...(song.fame !== undefined ? { fame: song.fame } : {}),
      ...(song.titleAliases?.length ? { titleAliases: song.titleAliases } : {}),
      ...(song.artistAliases?.length ? { artistAliases: song.artistAliases } : {}),
      intro: `audio/${row.intro_file}`,
      iconic: `audio/${row.iconic_file}`,
    };
    files.push({ name: entry.intro, path: intro, size: introSize }, { name: entry.iconic, path: iconic, size: iconicSize });
    if (cover && coverSize !== null && coverSize !== undefined) {
      entry.cover = `covers/${coverFile}`;
      files.push({ name: entry.cover, path: cover, size: coverSize });
    }
    songs.push(entry);
  }
  if (!songs.length) throw new Error('No hay canciones elegibles con sus cortes en esa carpeta.');

  // Se escribe a un temporal y se renombra al final: un paquete a medias nunca parece completo.
  await mkdir(dirname(values.out), { recursive: true });
  const partial = `${values.out}.parcial`;
  const out = createWriteStream(partial);
  const json = Buffer.from(JSON.stringify({ version: 1, created: new Date().toISOString(), songs }));
  await write(out, tarHeader('catalogo.json', json.length, Date.now()));
  await write(out, json);
  await write(out, padding(json.length));
  let bytes = 0;
  for (const [i, file] of files.entries()) {
    await write(out, tarHeader(file.name, file.size));
    const copied = await copy(out, file.path);
    if (copied !== file.size) throw new Error(`${file.path} cambió mientras se copiaba.`);
    await write(out, padding(file.size));
    bytes += file.size;
    if ((i + 1) % 500 === 0) console.error(`${i + 1}/${files.length} archivos, ${(bytes / 1e9).toFixed(2)} GB`);
  }
  await write(out, tarEnd());
  out.end();
  await once(out, 'finish');
  await rename(partial, values.out);
  console.log(JSON.stringify({ out: values.out, songs: songs.length, files: files.length, bytes, missing }));
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
