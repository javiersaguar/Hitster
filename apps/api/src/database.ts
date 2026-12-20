import { readdir, readFile } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';

export const databaseUrl = () => process.env.DATABASE_URL ?? 'postgres://hitster:hitster@127.0.0.1:5547/hitster';

export function makePool(connectionString = databaseUrl()): Pool {
  return new Pool({ connectionString });
}

export async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate(pool: Pool): Promise<void> {
  const directory = new URL('../../../db/migrations/', import.meta.url);
  const files = (await readdir(directory)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();

  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(4549873)');
    await client.query('CREATE TABLE IF NOT EXISTS hitster_migrations (filename text PRIMARY KEY)');
    const applied = await client.query<{ filename: string }>('SELECT filename FROM hitster_migrations');
    const known = new Set(applied.rows.map((row) => row.filename));
    for (const file of files) {
      if (known.has(file)) continue;
      await client.query(await readFile(new URL(file, directory), 'utf8'));
      await client.query('INSERT INTO hitster_migrations(filename) VALUES ($1)', [file]);
    }
  });
}
