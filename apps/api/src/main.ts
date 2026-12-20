import { audioDirectory } from './audio.ts';
import { makePool, migrate } from './database.ts';
import { buildServer } from './server.ts';

const pool = makePool();
try {
  await migrate(pool);
  const server = await buildServer(pool, audioDirectory(), true);
  await server.listen({ host: '127.0.0.1', port: Number(process.env.HITSTER_PORT ?? 5174) });
  const close = async () => {
    await server.close();
    await pool.end();
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} catch (error) {
  await pool.end();
  throw error;
}
