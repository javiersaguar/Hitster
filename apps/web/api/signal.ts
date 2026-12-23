import { redisMailbox } from '../servidor/buzon.js';
import { signalFetch } from '../servidor/senales.js';

/**
 * `/signal` en la web publicada (ver `vercel.json`). Las claves las pone la base de
 * datos al conectarla al proyecto; sin ella responde 503 y la app lo explica.
 */
const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

export default { fetch: signalFetch(url && token ? redisMailbox(url, token) : null) };
