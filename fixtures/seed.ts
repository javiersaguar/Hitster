import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { audioDirectory } from '../apps/api/src/audio.ts';
import { makePool, migrate, transaction } from '../apps/api/src/database.ts';
import { demoSongs } from './songs.ts';
import { demoWave } from './wave.ts';

const pool = makePool();
try {
  await migrate(pool);
  const directory = audioDirectory();
  await mkdir(directory, { recursive: true });
  await transaction(pool, async (db) => {
    for (const [index, song] of demoSongs.entries()) {
      const intro = `${song.id}-intro.wav`;
      const iconic = `${song.id}-iconic.wav`;
      await writeFile(join(directory, intro), demoWave(index, false));
      await writeFile(join(directory, iconic), demoWave(index, true));
      await db.query(`
        INSERT INTO catalog_songs (id, family_id, metadata, intro_file, iconic_file, is_demo)
        VALUES ($1, $2, $3, $4, $5, true)
        ON CONFLICT (id) DO UPDATE SET metadata = catalog_songs.metadata || EXCLUDED.metadata
      `, [song.id, song.familyId, song, intro, iconic]);
    }
  });
  console.log(`${demoSongs.length} canciones ficticias preparadas con dos melodías de prueba.`);
} finally {
  await pool.end();
}
