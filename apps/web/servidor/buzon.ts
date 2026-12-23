/**
 * Donde esperan los mensajes entre la pantalla y los mandos hasta que alguien los
 * recoge. En casa basta la memoria del servidor; en Vercel cada petición puede caer
 * en una máquina distinta y hace falta una base de datos común (Redis).
 */
export interface Row {
  id: string;
  data: string;
}

export interface Mailbox {
  /** Crea la cola o, si ya está, alarga su vida. */
  open: (key: string) => Promise<void>;
  drop: (key: string) => Promise<void>;
  /** `existing`: solo si la cola está creada. Devuelve false si no lo está. */
  append: (key: string, data: string, existing: boolean) => Promise<boolean>;
  /** Lo posterior a `since`; todo si va vacío. */
  read: (key: string, since: string) => Promise<Row[]>;
  put: (key: string, value: string) => Promise<void>;
  get: (key: string) => Promise<string | null>;
}

export const TTL_SECONDS = 2 * 60 * 60;
const ANSWER_SECONDS = 120;
const MAX_ROWS = 400;
const BATCH = 100;
const MAX_KEYS = 512;

export function memoryMailbox(now = () => Date.now()): Mailbox {
  const queues = new Map<string, { rows: Row[]; touched: number }>();
  const values = new Map<string, { value: string; until: number }>();
  let counter = 0;

  const sweep = () => {
    for (const [key, queue] of queues) if (now() - queue.touched > TTL_SECONDS * 1000) queues.delete(key);
    for (const [key, item] of values) if (now() > item.until) values.delete(key);
  };
  const queue = (key: string) => {
    let found = queues.get(key);
    if (!found) {
      if (queues.size >= MAX_KEYS) throw new Error('full');
      found = { rows: [], touched: now() };
      queues.set(key, found);
    }
    found.touched = now();
    return found;
  };

  return {
    async open(key) {
      sweep();
      queue(key);
    },
    async drop(key) {
      queues.delete(key);
    },
    async append(key, data, existing) {
      sweep();
      if (existing && !queues.has(key)) return false;
      const { rows } = queue(key);
      rows.push({ id: String(++counter), data });
      if (rows.length > MAX_ROWS) rows.splice(0, rows.length - MAX_ROWS);
      return true;
    },
    async read(key, since) {
      sweep();
      const after = Number(since || 0);
      return (queues.get(key)?.rows ?? []).filter((row) => Number(row.id) > after).slice(0, BATCH);
    },
    async put(key, value) {
      values.set(key, { value, until: now() + ANSWER_SECONDS * 1000 });
    },
    async get(key) {
      sweep();
      return values.get(key)?.value ?? null;
    },
  };
}

type Reply = { result?: unknown; error?: string };

/** Redis por HTTP (Upstash). Cada cola es un stream: los mensajes salen en orden y caducan solos. */
export function redisMailbox(url: string, token: string, request: typeof fetch = fetch): Mailbox {
  const run = async (...commands: (string | number)[][]): Promise<unknown[]> => {
    const response = await request(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!response.ok) throw new Error(`redis_${response.status}`);
    const replies = (await response.json()) as Reply[];
    const failed = replies.find((reply) => reply.error);
    if (failed) throw new Error(failed.error);
    return replies.map((reply) => reply.result);
  };

  return {
    async open(key) {
      const [alive] = await run(['EXPIRE', key, TTL_SECONDS]);
      // Un stream existe desde su primer mensaje; este va vacío y nadie lo lee.
      if (!alive) await run(['XADD', key, '*', 'd', ''], ['EXPIRE', key, TTL_SECONDS]);
    },
    async drop(key) {
      await run(['DEL', key]);
    },
    async append(key, data, existing) {
      if (existing) {
        const [id] = await run(['XADD', key, 'NOMKSTREAM', 'MAXLEN', '~', MAX_ROWS, '*', 'd', data]);
        return id !== null;
      }
      await run(['XADD', key, 'MAXLEN', '~', MAX_ROWS, '*', 'd', data], ['EXPIRE', key, TTL_SECONDS]);
      return true;
    },
    async read(key, since) {
      const [rows] = await run(['XRANGE', key, since ? `(${since}` : '-', '+', 'COUNT', BATCH]);
      return ((rows as [string, string[]][] | null) ?? []).map(([id, fields]) => ({ id, data: fields[1] ?? '' })).filter((row) => row.data);
    },
    async put(key, value) {
      await run(['SET', key, value, 'EX', ANSWER_SECONDS]);
    },
    async get(key) {
      const [value] = await run(['GET', key]);
      return typeof value === 'string' ? value : null;
    },
  };
}
