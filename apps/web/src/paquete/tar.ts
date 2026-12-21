/**
 * Lector de archivos TAR (ustar) por flujo. El paquete sin conexión pesa varios
 * GB, así que nunca se carga entero en memoria: se leen las entradas una a una.
 */
export interface TarEntry {
  name: string;
  data: Uint8Array;
}

const BLOCK = 512;
const decoder = new TextDecoder();

/** Cola de trozos del flujo: entrega bytes exactos sin copiar todo cada vez. */
class Chunks {
  private parts: Uint8Array[] = [];
  private length = 0;

  constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  /** Bytes leídos del flujo hasta ahora, para la barra de progreso. */
  consumed = 0;

  /** null solo si el flujo acaba justo aquí; si acaba a medias, el paquete está cortado. */
  async take(n: number): Promise<Uint8Array | null> {
    while (this.length < n) {
      const { done, value } = await this.reader.read();
      if (done) {
        if (this.length) throw new Error('El paquete está incompleto.');
        return null;
      }
      if (value.length) {
        this.parts.push(value);
        this.length += value.length;
      }
    }
    const out = new Uint8Array(n);
    let filled = 0;
    while (filled < n) {
      const part = this.parts[0]!;
      const used = Math.min(part.length, n - filled);
      out.set(part.subarray(0, used), filled);
      filled += used;
      if (used === part.length) this.parts.shift();
      else this.parts[0] = part.subarray(used);
    }
    this.length -= n;
    this.consumed += n;
    return out;
  }
}

const text = (block: Uint8Array, start: number, length: number) => {
  const slice = block.subarray(start, start + length);
  const end = slice.indexOf(0);
  return decoder.decode(end === -1 ? slice : slice.subarray(0, end));
};

const octal = (block: Uint8Array, start: number, length: number) => {
  const value = text(block, start, length).trim();
  return value ? parseInt(value, 8) : 0;
};

/** Recorre las entradas de archivo del TAR. `onBytes` recibe los bytes leídos. */
export async function* readTar(
  stream: ReadableStream<Uint8Array>,
  onBytes?: (consumed: number) => void,
): AsyncGenerator<TarEntry> {
  const reader = stream.getReader();
  const chunks = new Chunks(reader);
  try {
    while (true) {
      const header = await chunks.take(BLOCK);
      if (!header || header.every((byte) => byte === 0)) return;
      const size = octal(header, 124, 12);
      const type = String.fromCharCode(header[156]!);
      const prefix = text(header, 345, 155);
      const name = prefix ? `${prefix}/${text(header, 0, 100)}` : text(header, 0, 100);
      if (!Number.isSafeInteger(size) || size < 0) throw new Error('El paquete está dañado.');
      const data = await chunks.take(size);
      if (!data) throw new Error('El paquete está incompleto.');
      const padding = (BLOCK - (size % BLOCK)) % BLOCK;
      if (padding && !(await chunks.take(padding))) throw new Error('El paquete está incompleto.');
      onBytes?.(chunks.consumed);
      // Solo interesan los archivos normales; las carpetas y metadatos se saltan.
      if (type === '0' || type === '\0') yield { name, data };
    }
  } finally {
    reader.releaseLock();
  }
}
